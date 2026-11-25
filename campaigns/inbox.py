"""Reads each mailbox's INBOX by IMAP, matches messages to campaign threads and reacts to them.

Resume point: outreach_mailboxes.sync {uidValidity, lastUid}. A restart continues after lastUid; when the server's
UIDVALIDITY changes (folder rebuilt) the sync restarts from the last few days, and Message-ID dedupe stops a
message from being processed twice.

Matching: In-Reply-To / References of the incoming mail (and the original Message-ID quoted in a bounce report)
against outreach_messages.rfcMessageId of the user's outbound mail.

Reactions: a reply stops the sequence (and, optionally, the other contacts at that company), creates a reply
draft; out-of-office pauses until the return date; a bounce stops it and suppresses the address everywhere;
an unsubscribe / not-interested stops it and adds the address to the user's do-not-contact list.
"""
import json
import logging
import re
from datetime import timedelta

from . import drafts as dr
from . import engine
from . import mailbox as mb
from . import schedule as sch
from . import transport
from .store import (ACTIVE_STATES, BOUNCED, CAMPAIGNS, DRAFT_PENDING, ENROLLMENTS, MAILBOXES, MESSAGES, PAUSED_OOO,
                    REPLIED, STOPPED, THREADS, UNSUBSCRIBED, email_domain, log_event, now, suppress, to_oid)

log = logging.getLogger("campaigns")

LABELS = ("interested", "referral", "question", "not_now", "not_interested", "unsubscribe", "ooo", "bounce", "other")
POSITIVE = ("interested", "referral")
SYNC_LEASE_SEC = 240
MAX_PER_SYNC = 200

BOUNCE_SUBJECT = re.compile(r"delivery status notification|undeliverable|undelivered|returned mail|"
                            r"mail delivery (failed|subsystem)|failure notice|delivery has failed|address not found", re.I)
OOO_SUBJECT = re.compile(r"out of (the )?office|automatic reply|auto[- ]?reply|autoreply|on leave|vacation|away from", re.I)
UNSUB_TEXT = re.compile(r"\b(unsubscribe|remove me|stop (emailing|contacting|sending)|do not (email|contact)|"
                        r"take me off)\b", re.I)
NOT_INTERESTED_TEXT = re.compile(r"\b(not interested|no thanks|no thank you|not looking|no openings|"
                                 r"not hiring|position (has been|is) filled)\b", re.I)


# --- classification -------------------------------------------------------------------------------------

def rule_classify(parsed):
    """Fast, deterministic labels for bounces / auto-replies / opt-outs. None = let the LLM decide."""
    sender = parsed.get("from") or ""
    if parsed.get("isReport") or re.search(r"mailer-daemon|postmaster", sender, re.I) or \
            BOUNCE_SUBJECT.search(parsed.get("subject") or ""):
        return {"label": "bounce"}
    auto = parsed.get("autoSubmitted") or ""
    hdrs = parsed.get("headers") or {}
    if (auto and auto != "no") or "X-Autoreply" in hdrs or "X-Autorespond" in hdrs or \
            OOO_SUBJECT.search(parsed.get("subject") or ""):
        return {"label": "ooo", "oooUntil": None}
    text = parsed.get("newText") or ""
    if UNSUB_TEXT.search(text):
        return {"label": "unsubscribe"}
    return None


def llm_classify(parsed):
    """{label, summary, oooUntil?} from the LLM; never raises."""
    system = (
        "You classify replies to a job seeker's cold email to a recruiter/HR person. Labels:\n"
        "interested (wants to talk, asks for resume/availability, invites to apply or interview), "
        "referral (points to another person or team), question (asks something before deciding), "
        "not_now (maybe later / no openings now but open to keeping in touch), not_interested (a clear no), "
        "unsubscribe (asks not to be contacted), ooo (automatic out-of-office), other.\n"
        'Return ONLY JSON: {"label": "...", "summary": "one short sentence", '
        '"oooUntil": "YYYY-MM-DD or null (only for ooo: the return date if stated)"}'
    )
    user = f"Subject: {parsed.get('subject')}\nFrom: {parsed.get('fromName')} <{parsed.get('from')}>\n\n{(parsed.get('newText') or parsed.get('bodyText') or '')[:3000]}"
    try:
        import groq_client
        raw = groq_client.call_ai_chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
                                       format_json=True, temperature=0.0, timeout=30, max_tokens=300)
        data = groq_client.safe_parse_json(raw) if hasattr(groq_client, "safe_parse_json") else json.loads(raw)
        if isinstance(data, dict) and data.get("label") in LABELS:
            return {"label": data["label"], "summary": (data.get("summary") or "")[:300],
                    "oooUntil": data.get("oooUntil")}
    except Exception as e:  # noqa: BLE001
        log.warning("Reply classification failed: %s", e)
    text = parsed.get("newText") or ""
    if NOT_INTERESTED_TEXT.search(text):
        return {"label": "not_interested", "summary": ""}
    return {"label": "other", "summary": ""}


def classify(parsed, use_llm=True):
    res = rule_classify(parsed)
    if res and res["label"] != "ooo":
        return res
    if res and res["label"] == "ooo":
        if use_llm:  # the LLM can read the return date
            got = llm_classify(parsed)
            if got.get("label") == "ooo":
                return got
        return res
    return llm_classify(parsed) if use_llm else {"label": "other", "summary": ""}


# --- matching / applying --------------------------------------------------------------------------------

def match_outbound(db, user_id, parsed):
    ids = [i for i in ([parsed.get("inReplyTo")] + list(reversed(parsed.get("references") or [])) +
                       list(parsed.get("embeddedIds") or [])) if i]
    for rid in ids:
        m = db[MESSAGES].find_one({"userId": user_id, "rfcMessageId": rid, "direction": "out"})
        if m:
            return m
    return None


def _ooo_until(value):
    dt = sch.parse_iso(value) if value else None
    if dt and now() < dt < now() + timedelta(days=60):
        return dt + timedelta(hours=8)
    return now() + timedelta(days=3)


def _sync_to_email_tracker(db, uid, out, parsed, label, bounce_info=None):
    """Mirrors campaign inbound replies/bounces into email_threads for unified analytics & AI scoring."""
    try:
        import email_tracker
        in_mid = email_tracker.normalize_message_id(parsed.get("rfcMessageId"))
        out_mid = email_tracker.normalize_message_id(out.get("rfcMessageId"))
        tdoc = db[email_tracker.COLLECTION].find_one({"userId": uid, "messageIds": out_mid}) if out_mid else None
        if not tdoc:
            return
        msg_entry = {
            "direction": "in",
            "kind": "bounce" if label == "bounce" else ("auto_reply" if label == "ooo" else "reply"),
            "messageId": in_mid,
            "inReplyTo": email_tracker.normalize_message_id(parsed.get("inReplyTo")),
            "from": (parsed.get("from") or "").lower(),
            "to": parsed.get("to") or [],
            "subject": parsed.get("subject") or "",
            "bodyText": (parsed.get("newText") or parsed.get("bodyText") or "")[:20000],
            "snippet": (parsed.get("newText") or parsed.get("bodyText") or "")[:300],
            "at": parsed.get("date") or now(),
        }
        tdoc["messages"] = list(tdoc.get("messages") or []) + [msg_entry]
        if label == "bounce":
            tdoc["status"] = "bounced"
            tdoc["delivery"] = {
                "status": "bounced",
                "category": (bounce_info or {}).get("category"),
                "smtpCode": (bounce_info or {}).get("smtpCode"),
                "diagnostic": (bounce_info or {}).get("diagnostic"),
                "provider": (bounce_info or {}).get("provider"),
                "lastAttemptAt": now(),
            }
        else:
            tdoc["delivery"] = {**(tdoc.get("delivery") or {}), "status": "ok"}
        analysis = email_tracker.analyze_and_score_thread(tdoc)
        new_status = "bounced" if label == "bounce" else email_tracker.outcome_to_thread_status(analysis["outcome"])
        upd = {
            "$set": {
                "status": new_status,
                "delivery": tdoc["delivery"],
                "aiAnalysis": analysis,
                "lastInboundAt": parsed.get("date") or now(),
                "lastCheckedAt": now(),
                "updatedAt": now(),
            },
            "$push": {"messages": msg_entry},
        }
        if in_mid:
            upd["$addToSet"] = {"messageIds": in_mid}
        db[email_tracker.COLLECTION].update_one({"_id": tdoc["_id"]}, upd)
    except Exception:
        log.debug("email_tracker mirror skipped", exc_info=True)


def apply_inbound(db, user_id, mailbox, parsed, classify_fn=None, write_reply=True):
    """Stores one inbound message and reacts to it. Returns the label, or None when it's not campaign mail."""
    uid = to_oid(user_id)
    if parsed.get("from") and parsed["from"] == (mailbox.get("email") or "").lower():
        return None  # our own copy
    out = match_outbound(db, uid, parsed)
    if not out:
        return None
    if parsed.get("rfcMessageId") and db[MESSAGES].find_one({"userId": uid, "rfcMessageId": parsed["rfcMessageId"],
                                                            "direction": "in"}):
        return "duplicate"
    thread = db[THREADS].find_one({"_id": out["threadId"]})
    e = db[ENROLLMENTS].find_one({"_id": out["enrollmentId"]})
    if not thread or not e:
        return None
    verdict = (classify_fn or classify)(parsed)
    label = verdict.get("label") or "other"
    at = parsed.get("date") or now()
    msg = {"userId": uid, "campaignId": e["campaignId"], "enrollmentId": e["_id"], "threadId": thread["_id"],
           "mailboxId": mailbox["_id"], "direction": "in", "kind": "bounce" if label == "bounce" else "inbound",
           "rfcMessageId": parsed.get("rfcMessageId"), "inReplyTo": parsed.get("inReplyTo"),
           "references": parsed.get("references") or [], "from": parsed.get("from"), "fromName": parsed.get("fromName"),
           "to": parsed.get("to") or [], "subject": parsed.get("subject"), "bodyText": parsed.get("bodyText"),
           "newText": parsed.get("newText"), "status": "received", "classification": verdict, "at": at,
           "receivedAt": now(), "createdAt": now(), "updatedAt": now()}
    msg["_id"] = db[MESSAGES].insert_one(msg).inserted_id

    if label == "bounce":
        db[MESSAGES].update_one({"_id": out["_id"]}, {"$set": {"status": "bounced", "updatedAt": now()}})
        if e.get("state") in ACTIVE_STATES or e.get("state") == "completed":
            engine.finish(db, e, BOUNCED, "Bounced")
        b_info = None
        try:
            from hr_finder.delivery.bounce import parse_bounce
            from hr_finder.delivery.feedback import record_bounce
            raw_text = f"{parsed.get('subject', '')}\n{parsed.get('newText') or parsed.get('bodyText') or ''}"
            b_info = parse_bounce(raw_text, fallback_recipient=e.get("toEmail"))
            record_bounce(db, b_info, user_id=uid, source="campaigns")
        except Exception as exc:
            log.warning("Delivery feedback failed on bounce: %s", exc)
            suppress(db, None, email=e["toEmail"], reason="bounce")
        log_event(db, e, "bounced", category=(b_info or {}).get("category"), smtpCode=(b_info or {}).get("smtpCode"))
        _sync_to_email_tracker(db, uid, out, parsed, label, bounce_info=b_info)
        return label

    # a person (or their auto-responder) wrote back: this is part of the conversation
    refs = list(thread.get("references") or [])
    if parsed.get("rfcMessageId") and parsed["rfcMessageId"] not in refs:
        refs.append(parsed["rfcMessageId"])
    upd = {"references": refs[-30:], "lastMessageAt": at, "lastMessageId": msg["_id"]}
    if label != "ooo":
        upd.update({"lastInboundAt": at, "lastLabel": label, "status": "needs_reply"
                    if label in ("interested", "referral", "question", "not_now", "other") else "closed"})
        if parsed.get("rfcMessageId"):
            upd["lastRfcMessageId"] = parsed["rfcMessageId"]
    db[THREADS].update_one({"_id": thread["_id"]}, {"$set": upd, "$inc": {"unread": 1 if label != "ooo" else 0}})

    if label == "ooo":
        if e.get("state") in (engine.SCHEDULED, engine.AWAITING_APPROVAL):
            db[ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {
                "state": PAUSED_OOO, "resumeAt": _ooo_until(verdict.get("oooUntil")), "updatedAt": now()}})
            log_event(db, e, "ooo")  # once per pause, not per auto-reply
        return label

    # analytics count people, not messages: only the first answer in a thread is a "reply"
    first_answer = not db[MESSAGES].find_one({"threadId": thread["_id"], "direction": "in", "kind": "inbound",
                                              "_id": {"$ne": msg["_id"]},
                                              "classification.label": {"$nin": ["ooo", "bounce"]}})

    if label == "unsubscribe" or label == "not_interested":
        suppress(db, uid, email=e["toEmail"], reason=label)
        engine.finish(db, e, UNSUBSCRIBED if label == "unsubscribe" else STOPPED,
                      "Asked not to be contacted" if label == "unsubscribe" else "Not interested")
        if first_answer:
            log_event(db, e, "replied", label=label, stepIndex=max(0, int(e.get("stepIndex") or 1) - 1))
        if label == "unsubscribe":
            log_event(db, e, "unsubscribed")
        return label

    # a real reply: stop the sequence, tell the user, prepare an answer
    if e.get("state") != REPLIED:
        engine.finish(db, e, REPLIED, f"Replied ({label})")
    step_hit = max(0, int(e.get("stepIndex") or 1) - 1)  # the step this answers
    if first_answer:
        log_event(db, e, "replied", label=label, stepIndex=step_hit)
        if label in POSITIVE:
            log_event(db, e, "positive", label=label, stepIndex=step_hit)
    db["hr_user_interactions"].update_one({"userId": uid, "contactId": e["contactId"]},
                                          {"$set": {"emailReplied": True, "lastEmailReplyDate": at.strftime("%Y-%m-%d")}})
    campaign = db[CAMPAIGNS].find_one({"_id": e["campaignId"]}) or {}
    if engine.settings_of(campaign).get("stopOnCompanyReply"):
        dom = email_domain(e["toEmail"])
        company = ((e.get("contact") or {}).get("company") or "").strip().lower()
        for other in db[ENROLLMENTS].find({"campaignId": e["campaignId"], "active": True, "_id": {"$ne": e["_id"]}}):
            same_dom = dom and email_domain(other.get("toEmail")) == dom and dom not in FREE_MAIL
            same_co = company and ((other.get("contact") or {}).get("company") or "").strip().lower() == company
            if same_dom or same_co:
                engine.finish(db, other, STOPPED, "Someone at this company replied")
    db["activity_logs"].insert_one({
        "userId": uid, "type": "EMAIL_REPLY", "title": f"Reply from {parsed.get('fromName') or parsed.get('from')}",
        "description": verdict.get("summary") or parsed.get("subject") or "", "color": "amber", "timestamp": now(),
        "metadata": {"campaignId": str(e["campaignId"]), "threadId": str(thread["_id"]), "label": label}})
    if write_reply and label in ("interested", "referral", "question", "not_now", "other"):
        try:
            user = db["users"].find_one({"_id": uid}) or {}
            thread = db[THREADS].find_one({"_id": thread["_id"]})
            written = dr.write_reply(db, e, campaign, thread, msg, user)
            dr.save(db, e, written, DRAFT_PENDING, thread=thread, in_reply_to_message=msg)
        except Exception:  # noqa: BLE001
            log.exception("Reply draft failed")
    _sync_to_email_tracker(db, uid, out, parsed, label)
    return label


FREE_MAIL = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "outlook.in", "icloud.com", "yopmail.com",
             "proton.me", "protonmail.com", "live.com", "rediffmail.com"}


# --- sync -----------------------------------------------------------------------------------------------

def _claim_sync(db, mailbox_id, owner):
    at = now()
    return db[MAILBOXES].find_one_and_update(
        {"_id": mailbox_id, "$or": [{"sync.leaseUntil": None}, {"sync.leaseUntil": {"$lte": at}},
                                    {"sync.leaseOwner": owner}]},
        {"$set": {"sync.leaseOwner": owner, "sync.leaseUntil": at + timedelta(seconds=SYNC_LEASE_SEC)}},
        return_document=True)


def sync_mailbox(db, mailbox, owner=None, imap_factory=None, classify_fn=None, since_days=3):
    """Processes new INBOX mail of one mailbox. Returns {fetched, matched, labels}."""
    owner = owner or engine.worker_id()
    claimed = _claim_sync(db, mailbox["_id"], owner)
    if not claimed:
        return {"skipped": "another worker is syncing"}
    stats = {"fetched": 0, "matched": 0, "labels": {}}
    try:
        cfg, _ = mb.user_email_config(db, mailbox["userId"])
        settings = mb.imap_settings(cfg)
        if not settings or (cfg.get("email") or "").lower() != mailbox["email"]:
            return {"skipped": "no IMAP settings for this mailbox"}
        factory = imap_factory or (lambda: transport.Imap(*settings))
        sync = claimed.get("sync") or {}
        with factory() as imap:
            validity = imap.select("INBOX")
            last_uid = sync.get("lastUid") if sync.get("uidValidity") == validity else None
            uids = imap.uids_after(last_uid, since_days=since_days)[:MAX_PER_SYNC]
            for u in uids:
                raw = imap.fetch(u)
                stats["fetched"] += 1
                if raw:
                    try:
                        parsed = transport.parse_message(raw)
                        label = apply_inbound(db, mailbox["userId"], mailbox, parsed, classify_fn=classify_fn)
                        if label:
                            stats["matched"] += 1
                            stats["labels"][label] = stats["labels"].get(label, 0) + 1
                    except Exception:  # noqa: BLE001 - one odd message must not block the cursor
                        log.exception("Inbound message %s failed", u)
                db[MAILBOXES].update_one({"_id": mailbox["_id"]}, {"$set": {
                    "sync.uidValidity": validity, "sync.lastUid": u}})
            if not uids and sync.get("uidValidity") != validity:
                db[MAILBOXES].update_one({"_id": mailbox["_id"]}, {"$set": {"sync.uidValidity": validity}})
        db[MAILBOXES].update_one({"_id": mailbox["_id"]}, {"$set": {"sync.lastSyncAt": now(), "sync.lastError": None}})
    except Exception as e:  # noqa: BLE001
        log.warning("Mailbox sync failed for %s: %s", mailbox.get("email"), e)
        db[MAILBOXES].update_one({"_id": mailbox["_id"]}, {"$set": {"sync.lastError": str(e)[:300]}})
        stats["error"] = str(e)[:300]
    finally:
        db[MAILBOXES].update_one({"_id": mailbox["_id"], "sync.leaseOwner": owner},
                                 {"$set": {"sync.leaseOwner": None, "sync.leaseUntil": None}})
    return stats


def sync_all(db, owner=None, user_id=None):
    """Syncs every mailbox that has campaign mail out (active or recently finished threads)."""
    flt = {"status": {"$ne": "paused"}}
    if user_id is not None:
        flt["userId"] = to_oid(user_id)
    out = {}
    for m in db[MAILBOXES].find(flt):
        if not db[THREADS].find_one({"mailboxId": m["_id"], "lastMessageAt": {"$gte": now() - timedelta(days=45)}}):
            continue
        out[m["email"]] = sync_mailbox(db, m, owner)
    return out
