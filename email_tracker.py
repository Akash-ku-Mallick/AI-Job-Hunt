# Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
# See LICENSE and NOTICE in the repository root for attribution and usage terms.

"""Privacy-scoped email thread ledger, AI thread scorer, and silent-failure sweeper.

Tracks only emails sent from the app (via RFC Message-ID and tracked recipient emails) so
unrelated personal emails in the user's inbox are never fetched in full, stored, or sent to any LLM.
"""
import argparse
import email
import json
import logging
import os
import re
import sys
from datetime import datetime, timedelta
from email.utils import getaddresses, make_msgid

from bson import ObjectId
from dotenv import load_dotenv

load_dotenv()

log = logging.getLogger("email_tracker")

COLLECTION = "email_threads"
MSGID_RE = re.compile(r"<[^<>\s]+@[^<>\s]+>")

OUTCOMES = (
    "OFFER",
    "INTERVIEW_INVITE",
    "POSITIVE_REPLY",
    "QUESTION",
    "REJECTION",
    "AUTO_REPLY",
    "BOUNCE_UNDELIVERABLE",
    "BOUNCE_POLICY",
    "BOUNCE_SENDER_BLOCKED",
    "BOUNCE_TEMP",
    "NO_REPLY_SILENT",
    "PENDING",
)

SUCCESS_OUTCOMES = ("OFFER", "INTERVIEW_INVITE", "POSITIVE_REPLY", "QUESTION")
POSITIVE_STATUSES = ("replied", "interview", "offer")
FAILED_STATUSES = ("bounced", "silent_failed")


def silent_failure_days() -> int:
    try:
        val = int(os.getenv("EMAIL_SILENT_FAILURE_DAYS", "3"))
        return max(1, val)
    except (TypeError, ValueError):
        return 3


def watcher_lookback_days() -> int:
    try:
        val = int(os.getenv("EMAIL_WATCHER_LOOKBACK_DAYS", "30"))
        return max(1, val)
    except (TypeError, ValueError):
        return 30


def normalize_message_id(raw: str | None) -> str:
    if not raw:
        return ""
    s = str(raw).strip().lower()
    m = MSGID_RE.search(s)
    if m:
        return m.group(0)
    if "@" in s and not s.startswith("<"):
        return f"<{s.strip('<>')}>"
    return s


def extract_message_ids(raw: str | None) -> list[str]:
    if not raw:
        return []
    found = [m.lower() for m in MSGID_RE.findall(str(raw))]
    if not found and "@" in str(raw):
        norm = normalize_message_id(raw)
        if norm:
            found.append(norm)
    # preserve order, dedupe
    out, seen = [], set()
    for mid in found:
        if mid and mid not in seen:
            seen.add(mid)
            out.append(mid)
    return out


def make_message_id(sender_email: str | None) -> str:
    domain = (sender_email or "localhost").split("@")[-1].strip() or "localhost"
    return make_msgid(idstring="jh", domain=domain).lower()


def _to_oid(val):
    if val is None or isinstance(val, ObjectId):
        return val
    try:
        return ObjectId(str(val))
    except Exception:
        return val


def ensure_thread_indexes(db) -> None:
    if db is None:
        return
    try:
        coll = db[COLLECTION]
        coll.create_index([("userId", 1), ("updatedAt", -1)])
        coll.create_index([("messageIds", 1)])
        coll.create_index([("userId", 1), ("toEmails", 1)])
        coll.create_index([("userId", 1), ("status", 1), ("lastOutboundAt", 1)])
        coll.create_index([("jobRef", 1)])
        coll.create_index([("gmailThreadId", 1)])
    except Exception as exc:
        log.debug("Index creation skipped: %s", exc)


def record_outbound_email(
    db,
    *,
    user_id,
    from_email: str,
    to_emails: list[str] | str,
    subject: str,
    body_text: str,
    message_id: str,
    in_reply_to: str | None = None,
    references: list[str] | None = None,
    source: str = "automation",
    job_id=None,
    job_ref: str = "",
    company: str = "",
    job_title: str = "",
    contact_id=None,
    archetype: str | None = None,
    opener: str | None = None,
    resume_mode: str | None = None,
    thread_id=None,
    sent_at: datetime | None = None,
):
    """Upserts an email_threads record for any email sent from the app."""
    if db is None:
        return None

    uid = _to_oid(user_id)
    now = sent_at or datetime.utcnow()
    norm_mid = normalize_message_id(message_id)
    norm_reply = normalize_message_id(in_reply_to)
    norm_refs = [normalize_message_id(r) for r in (references or []) if normalize_message_id(r)]

    rcpts = [to_emails] if isinstance(to_emails, str) else list(to_emails or [])
    rcpts = [r.strip().lower() for r in rcpts if r and "@" in r]
    primary_to = rcpts[0] if rcpts else ""
    sender_clean = (from_email or "").strip().lower()

    msg_entry = {
        "direction": "out",
        "kind": "reply" if (norm_reply or thread_id) else "initial",
        "messageId": norm_mid,
        "inReplyTo": norm_reply or None,
        "from": sender_clean,
        "to": rcpts,
        "subject": subject or "",
        "bodyText": (body_text or "")[:20000],
        "snippet": (body_text or "")[:300],
        "at": now,
    }

    existing = None
    if thread_id:
        existing = db[COLLECTION].find_one({"_id": _to_oid(thread_id)})
    if not existing and norm_reply:
        existing = db[COLLECTION].find_one({"userId": uid, "messageIds": norm_reply})
    if not existing and norm_refs:
        existing = db[COLLECTION].find_one({"userId": uid, "messageIds": {"$in": norm_refs}})
    if not existing and norm_mid:
        existing = db[COLLECTION].find_one({"userId": uid, "messageIds": norm_mid})

    all_mids = [m for m in [norm_mid, norm_reply, *norm_refs] if m]

    if existing:
        existing_mids = set(existing.get("messageIds") or [])
        already_has_msg = norm_mid and any(
            normalize_message_id(m.get("messageId")) == norm_mid for m in (existing.get("messages") or [])
        )
        update_ops: dict = {
            "$set": {
                "lastOutboundAt": now,
                "updatedAt": now,
                "status": existing.get("status") if existing.get("status") in POSITIVE_STATUSES else "sent",
            },
            "$addToSet": {
                "messageIds": {"$each": list(set(all_mids) - existing_mids) or all_mids},
                "toEmails": {"$each": rcpts},
            },
        }
        if not already_has_msg:
            update_ops["$push"] = {"messages": msg_entry}
        db[COLLECTION].update_one({"_id": existing["_id"]}, update_ops)
        return str(existing["_id"])

    doc = {
        "userId": uid,
        "jobId": _to_oid(job_id) if job_id else None,
        "jobRef": job_ref or "",
        "company": company or "",
        "jobTitle": job_title or "",
        "contactId": _to_oid(contact_id) if contact_id else None,
        "fromEmail": sender_clean,
        "toEmail": primary_to,
        "toEmails": rcpts,
        "rootMessageId": norm_mid,
        "messageIds": list(dict.fromkeys(all_mids)),
        "gmailThreadId": None,
        "source": source,
        "archetype": archetype,
        "opener": opener,
        "resumeMode": resume_mode,
        "subject": subject or "",
        "messages": [msg_entry],
        "status": "sent",
        "delivery": {"status": "pending", "category": None, "smtpCode": None, "diagnostic": None, "provider": None},
        "aiAnalysis": {
            "outcome": "PENDING",
            "score": None,
            "sentiment": "neutral",
            "summary": "Awaiting recipient response.",
            "whatWorkedOrFailed": "",
            "recommendedAction": "wait",
            "suggestedReply": "",
            "analyzedAt": None,
            "model": None,
        },
        "sentAt": now,
        "lastOutboundAt": now,
        "lastInboundAt": None,
        "lastCheckedAt": now,
        "createdAt": now,
        "updatedAt": now,
    }
    res = db[COLLECTION].insert_one(doc)
    return str(res.inserted_id)


def build_app_sent_ledger(db, user_id=None, lookback_days: int | None = None) -> dict:
    """Builds the privacy filter ledger of ONLY emails/threads originated by this app."""
    if db is None:
        return {"message_ids": set(), "recipient_emails": set(), "gmail_thread_ids": set(), "sender_emails": set()}

    uid = _to_oid(user_id) if user_id else None
    days = lookback_days if lookback_days is not None else watcher_lookback_days()
    cutoff = datetime.utcnow() - timedelta(days=days)

    message_ids: set[str] = set()
    recipient_emails: set[str] = set()
    gmail_thread_ids: set[str] = set()
    sender_emails: set[str] = set()

    def _add_mid(val):
        for m in extract_message_ids(val):
            message_ids.add(m)

    def _add_email(val):
        if isinstance(val, str) and "@" in val:
            recipient_emails.add(val.strip().lower())

    # 1. Unified email_threads collection
    t_flt: dict = {"$or": [{"lastOutboundAt": {"$gte": cutoff}}, {"sentAt": {"$gte": cutoff}}]}
    if uid is not None:
        t_flt["userId"] = uid
    for doc in db[COLLECTION].find(t_flt, {"messageIds": 1, "rootMessageId": 1, "toEmail": 1, "toEmails": 1, "gmailThreadId": 1, "fromEmail": 1}):
        _add_mid(doc.get("rootMessageId"))
        for mid in doc.get("messageIds") or []:
            _add_mid(mid)
        _add_email(doc.get("toEmail"))
        for em in doc.get("toEmails") or []:
            _add_email(em)
        if doc.get("gmailThreadId"):
            gmail_thread_ids.add(str(doc["gmailThreadId"]))
        if doc.get("fromEmail"):
            sender_emails.add(doc["fromEmail"].strip().lower())

    # 2. Legacy / manual jobs.outreach_history & sent_emails
    j_flt: dict = {"outreach_history.0": {"$exists": True}}
    if uid is not None:
        j_flt["userId"] = uid
    for job in db["jobs"].find(j_flt, {"outreach_history": 1, "sent_emails": 1}):
        for entry in job.get("outreach_history") or []:
            _add_mid(entry.get("messageId"))
            _add_email(entry.get("to"))
            for em in entry.get("toEmails") or []:
                _add_email(em)
        for em in job.get("sent_emails") or []:
            _add_email(em)

    # 3. Campaigns outreach_messages
    cm_flt: dict = {"direction": "out"}
    if uid is not None:
        cm_flt["userId"] = uid
    for cm in db["outreach_messages"].find(cm_flt, {"rfcMessageId": 1, "to": 1, "from": 1}):
        _add_mid(cm.get("rfcMessageId"))
        for em in cm.get("to") or []:
            _add_email(em)
        if cm.get("from"):
            sender_emails.add(cm["from"].strip().lower())

    # 4. Activity logs EMAIL_SENT
    a_flt: dict = {"type": "EMAIL_SENT", "timestamp": {"$gte": cutoff}}
    if uid is not None:
        a_flt["userId"] = uid
    for act in db["activity_logs"].find(a_flt, {"metadata": 1}):
        meta = act.get("metadata") or {}
        _add_mid(meta.get("messageId"))
        _add_email(meta.get("recipientEmail"))
        for em in meta.get("toEmails") or []:
            _add_email(em)

    # Never treat the user's own sender address as a tracked external recipient
    recipient_emails -= sender_emails

    return {
        "message_ids": message_ids,
        "recipient_emails": recipient_emails,
        "gmail_thread_ids": gmail_thread_ids,
        "sender_emails": sender_emails,
    }


def is_bounce_like(from_addr: str = "", subject: str = "", content_type: str = "") -> bool:
    s = f"{from_addr} {subject} {content_type}".lower()
    return any(
        k in s
        for k in (
            "mailer-daemon",
            "postmaster",
            "delivery status notification",
            "undeliverable",
            "undelivered",
            "returned mail",
            "mail delivery failed",
            "mail delivery subsystem",
            "failure notice",
            "delivery has failed",
            "multipart/report",
        )
    )


def message_matches_ledger(
    ledger: dict,
    *,
    from_addr: str = "",
    to_addrs: list[str] | None = None,
    in_reply_to: str = "",
    references: str = "",
    embedded_ids: list[str] | None = None,
    gmail_thread_id: str = "",
    failed_recipients: list[str] | None = None,
    subject: str = "",
    content_type: str = "",
) -> tuple[bool, str]:
    """Privacy gate: returns (True, match_reason) ONLY if the message belongs to an app-sent email/thread."""
    mids = ledger.get("message_ids") or set()
    rcpts = ledger.get("recipient_emails") or set()
    tids = ledger.get("gmail_thread_ids") or set()
    senders = ledger.get("sender_emails") or set()

    from_clean = (from_addr or "").strip().lower()

    # 1. Exact Gmail thread match (already verified earlier)
    if gmail_thread_id and str(gmail_thread_id) in tids:
        return True, "gmail_thread_id"

    # 2. Exact RFC In-Reply-To / References / DSN embedded Message-ID match
    candidate_ids = extract_message_ids(in_reply_to) + extract_message_ids(references)
    for eid in embedded_ids or []:
        candidate_ids.extend(extract_message_ids(eid))
    for cid in candidate_ids:
        if cid in mids:
            return True, f"message_id:{cid}"

    # 3. Direct reply from a tracked recipient email ID (excluding self-sent copies unless in-thread)
    if from_clean and from_clean in rcpts and from_clean not in senders:
        return True, f"recipient_email:{from_clean}"

    # 4. Bounce / DSN mentioning a tracked recipient email
    if is_bounce_like(from_clean, subject, content_type):
        for fr in failed_recipients or []:
            fr_clean = fr.strip().lower()
            if fr_clean in rcpts:
                return True, f"bounce_recipient:{fr_clean}"
        for addr in to_addrs or []:
            if addr.strip().lower() in rcpts:
                return True, f"bounce_to:{addr.strip().lower()}"

    return False, ""


def find_or_backfill_thread(db, user_id, ledger_match_reason: str, msg_data: dict):
    """Finds an existing email_threads doc or backfills one from legacy jobs.outreach_history."""
    uid = _to_oid(user_id)
    candidate_ids = (
        extract_message_ids(msg_data.get("inReplyTo"))
        + extract_message_ids(msg_data.get("references"))
        + [m for eid in (msg_data.get("embeddedIds") or []) for m in extract_message_ids(eid)]
    )

    if msg_data.get("threadId"):
        doc = db[COLLECTION].find_one({"gmailThreadId": str(msg_data["threadId"])})
        if doc:
            return doc

    if candidate_ids:
        doc = db[COLLECTION].find_one({"messageIds": {"$in": candidate_ids}})
        if doc:
            return doc

    from_addr = (msg_data.get("fromAddress") or "").strip().lower()
    failed_rcpt = (msg_data.get("failedRecipient") or "").strip().lower()
    lookup_email = failed_rcpt or from_addr

    if lookup_email:
        flt = {"toEmails": lookup_email}
        if uid is not None:
            flt["userId"] = uid
        doc = db[COLLECTION].find_one(flt, sort=[("lastOutboundAt", -1)])
        if doc:
            return doc

    # Backfill from jobs.outreach_history if this was sent before email_threads existed
    job = None
    if candidate_ids:
        job = db["jobs"].find_one({"outreach_history.messageId": {"$in": candidate_ids}})
    if not job and lookup_email:
        job = db["jobs"].find_one({"sent_emails": lookup_email}, sort=[("updated_at", -1)])
    if job:
        hist = [h for h in (job.get("outreach_history") or []) if h.get("channel", "email") == "email"]
        last_h = hist[-1] if hist else {}
        mid = normalize_message_id(last_h.get("messageId")) or (candidate_ids[0] if candidate_ids else make_message_id("app"))
        tid = record_outbound_email(
            db,
            user_id=job.get("userId") or uid,
            from_email="",
            to_emails=last_h.get("toEmails") or ([last_h.get("to")] if last_h.get("to") else [lookup_email]),
            subject=last_h.get("subject") or f"Application for {job.get('Title', '')}",
            body_text=last_h.get("body") or "",
            message_id=mid,
            source="manual",
            job_id=job.get("_id"),
            job_ref=job.get("ReferenceURL") or "",
            company=job.get("Company") or "",
            job_title=job.get("Title") or "",
            resume_mode=(last_h.get("resume") or {}).get("mode"),
        )
        if tid:
            return db[COLLECTION].find_one({"_id": _to_oid(tid)})
    return None


def analyze_and_score_thread(thread_doc: dict, llm_fn=None) -> dict:
    """Runs bounce/rule intelligence + AI thread scoring on a matched app-sent thread."""
    messages = thread_doc.get("messages") or []
    delivery = thread_doc.get("delivery") or {}
    inbounds = [m for m in messages if m.get("direction") == "in"]
    outbounds = [m for m in messages if m.get("direction") == "out"]

    # 1. Explicit bounce outcome
    if thread_doc.get("status") == "bounced" or delivery.get("status") == "bounced":
        cat = delivery.get("category") or "unknown"
        outcome_map = {
            "undeliverable": ("BOUNCE_UNDELIVERABLE", 5, "retry_alternate_email", "Recipient mailbox does not exist (5.1.1). Pattern invalidated; try a different contact or verified email."),
            "policy_blocked": ("BOUNCE_POLICY", 15, "pivot_linkedin", "Recipient company blocks external cold emails via transport policy (5.7.1). Pivot to LinkedIn outreach."),
            "sender_blocked": ("BOUNCE_SENDER_BLOCKED", 10, "check_sender_auth", "Blocked by anti-spam / sender reputation filter (5.7.x). Check SPF/DKIM or send volume."),
            "temporarily_unavailable": ("BOUNCE_TEMP", 30, "followup_nudge", "Temporary server deferral / greylisting (4.x.x). Safe to retry later."),
        }
        outcome, score, action, reason = outcome_map.get(
            cat, ("BOUNCE_UNDELIVERABLE", 10, "retry_alternate_email", "Email bounced at destination mail server.")
        )
        diag = delivery.get("diagnostic") or ""
        return {
            "outcome": outcome,
            "score": score,
            "sentiment": "negative",
            "summary": f"{reason}" + (f" ({delivery.get('smtpCode')})" if delivery.get("smtpCode") else ""),
            "whatWorkedOrFailed": f"Delivery failed: {diag[:240]}" if diag else reason,
            "recommendedAction": action,
            "suggestedReply": "",
            "analyzedAt": datetime.utcnow(),
            "model": "delivery_intelligence",
        }

    # 2. Silent failure (N days passed without reply or bounce)
    if not inbounds:
        days_elapsed = 0
        last_out = thread_doc.get("lastOutboundAt") or thread_doc.get("sentAt")
        if isinstance(last_out, datetime):
            days_elapsed = max(0, (datetime.utcnow() - last_out).days)
        if thread_doc.get("status") == "silent_failed" or days_elapsed >= silent_failure_days():
            company = thread_doc.get("company") or "your team"
            role = thread_doc.get("jobTitle") or "the role"
            return {
                "outcome": "NO_REPLY_SILENT",
                "score": 18,
                "sentiment": "neutral",
                "summary": f"No reply or bounce received after {days_elapsed} day(s) (threshold: {silent_failure_days()}d).",
                "whatWorkedOrFailed": "Initial outreach received no response within the silent-failure window. Follow-up with a fresh value angle or pivot to LinkedIn.",
                "recommendedAction": "followup_nudge",
                "suggestedReply": (
                    f"Hi,\n\nFollowing up briefly on my note regarding the {role} role at {company}. "
                    f"Happy to share a quick 2-minute summary of my most relevant project if helpful.\n\nBest,"
                ),
                "analyzedAt": datetime.utcnow(),
                "model": "silent_failure_rule",
            }
        return {
            "outcome": "PENDING",
            "score": None,
            "sentiment": "neutral",
            "summary": "Sent; awaiting recipient response.",
            "whatWorkedOrFailed": "",
            "recommendedAction": "wait",
            "suggestedReply": "",
            "analyzedAt": datetime.utcnow(),
            "model": "pending",
        }

    # 3. AI Pipeline analysis on full thread (outbound + inbound replies)
    transcript_parts = []
    for m in messages[-12:]:
        who = "CANDIDATE (OUTBOUND)" if m.get("direction") == "out" else f"RECIPIENT ({m.get('from') or 'INBOUND'})"
        body = (m.get("bodyText") or m.get("snippet") or "")[:1800]
        transcript_parts.append(f"[{who} | Subject: {m.get('subject', '')}]\n{body}")
    transcript = "\n\n---\n\n".join(transcript_parts)

    system_prompt = (
        "You analyze a job seeker's cold outreach email thread (sent by the candidate and replies from the recruiter/HR).\n"
        "Classify the thread outcome, score outreach effectiveness from 0 to 100, diagnose what worked or failed, "
        "and draft a concise, ready-to-send reply/follow-up when appropriate.\n\n"
        "Scoring rubric:\n"
        "- 90-100: OFFER (formal job offer or contract)\n"
        "- 75-89: INTERVIEW_INVITE (requests call, interview, assessment, or availability)\n"
        "- 60-74: POSITIVE_REPLY or QUESTION (engaged response, referral, asks resume/details)\n"
        "- 40-55: AUTO_REPLY (out-of-office or automated acknowledgment)\n"
        "- 15-35: REJECTION (polite no / position filled / not moving forward)\n\n"
        "Return ONLY JSON:\n"
        "{\n"
        '  "outcome": "OFFER|INTERVIEW_INVITE|POSITIVE_REPLY|QUESTION|REJECTION|AUTO_REPLY",\n'
        '  "score": 0,\n'
        '  "sentiment": "positive|neutral|negative",\n'
        '  "summary": "1-2 sentence summary of thread state",\n'
        '  "whatWorkedOrFailed": "Specific reason the outreach succeeded or stalled",\n'
        '  "recommendedAction": "reply_in_thread|followup_nudge|wait_ooo|close",\n'
        '  "suggestedReply": "Short plain-text reply (or empty string if close)"\n'
        "}"
    )
    user_prompt = (
        f"Company: {thread_doc.get('company') or 'Unknown'}\n"
        f"Role: {thread_doc.get('jobTitle') or 'Unknown'}\n"
        f"Archetype: {thread_doc.get('archetype') or 'unknown'}\n\n"
        f"THREAD TRANSCRIPT:\n{transcript[:6000]}"
    )

    try:
        if llm_fn is None:
            import groq_client

            def _call(msgs):
                return groq_client.call_ai_chat(msgs, format_json=True, temperature=0.1, timeout=30, max_tokens=700)

            llm_fn = _call
            model_name = "groq_or_ollama"
        else:
            model_name = "custom_llm"

        raw = llm_fn([{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}])
        import groq_client

        data = groq_client.safe_parse_json(raw)
        outcome = str(data.get("outcome") or "POSITIVE_REPLY").upper()
        if outcome not in OUTCOMES:
            outcome = "POSITIVE_REPLY"
        try:
            score = max(0, min(100, int(round(float(data.get("score", 60))))))
        except (TypeError, ValueError):
            score = 60
        sentiment = str(data.get("sentiment") or ("positive" if score >= 60 else "negative" if score < 35 else "neutral")).lower()
        if sentiment not in ("positive", "neutral", "negative"):
            sentiment = "neutral"
        return {
            "outcome": outcome,
            "score": score,
            "sentiment": sentiment,
            "summary": str(data.get("summary") or "")[:400],
            "whatWorkedOrFailed": str(data.get("whatWorkedOrFailed") or "")[:400],
            "recommendedAction": str(data.get("recommendedAction") or "reply_in_thread"),
            "suggestedReply": str(data.get("suggestedReply") or "")[:1500],
            "analyzedAt": datetime.utcnow(),
            "model": model_name,
        }
    except Exception as exc:
        log.warning("AI thread scoring fallback due to error: %s", exc)
        last_in = inbounds[-1]
        subj = (last_in.get("subject") or "").lower()
        body = (last_in.get("bodyText") or last_in.get("snippet") or "").lower()
        if any(k in body for k in ("offer", "compensation", "joining")):
            outcome, score, sent, action = "OFFER", 95, "positive", "reply_in_thread"
        elif any(k in body for k in ("interview", "schedule", "availability", "call", "chat")):
            outcome, score, sent, action = "INTERVIEW_INVITE", 82, "positive", "reply_in_thread"
        elif any(k in body or k in subj for k in ("out of office", "auto-reply", "thank you for applying", "received your application")):
            outcome, score, sent, action = "AUTO_REPLY", 45, "neutral", "wait_ooo"
        elif any(k in body for k in ("not moving forward", "unfortunately", "position has been filled", "not selected")):
            outcome, score, sent, action = "REJECTION", 25, "negative", "close"
        else:
            outcome, score, sent, action = "POSITIVE_REPLY", 68, "positive", "reply_in_thread"

        return {
            "outcome": outcome,
            "score": score,
            "sentiment": sent,
            "summary": f"Inbound response received ({outcome.lower().replace('_', ' ')}).",
            "whatWorkedOrFailed": "Heuristic thread classification (LLM unavailable).",
            "recommendedAction": action,
            "suggestedReply": "",
            "analyzedAt": datetime.utcnow(),
            "model": "heuristic_fallback",
        }


def outcome_to_thread_status(outcome: str) -> str:
    return {
        "OFFER": "offer",
        "INTERVIEW_INVITE": "interview",
        "POSITIVE_REPLY": "replied",
        "QUESTION": "replied",
        "AUTO_REPLY": "ooo",
        "REJECTION": "rejected",
        "BOUNCE_UNDELIVERABLE": "bounced",
        "BOUNCE_POLICY": "bounced",
        "BOUNCE_SENDER_BLOCKED": "bounced",
        "BOUNCE_TEMP": "bounced",
        "NO_REPLY_SILENT": "silent_failed",
    }.get(outcome, "replied")


def sweep_silent_failures(db, user_id=None, days: int | None = None, now: datetime | None = None) -> int:
    """Marks sent threads with no reply/bounce after N days as silent_failed."""
    if db is None:
        return 0
    n_days = days if days is not None else silent_failure_days()
    now_dt = now or datetime.utcnow()
    cutoff = now_dt - timedelta(days=n_days)

    flt: dict = {
        "status": "sent",
        "lastInboundAt": None,
        "lastOutboundAt": {"$lte": cutoff},
    }
    if user_id is not None:
        flt["userId"] = _to_oid(user_id)

    updated = 0
    for doc in db[COLLECTION].find(flt):
        doc["status"] = "silent_failed"
        analysis = analyze_and_score_thread(doc)
        db[COLLECTION].update_one(
            {"_id": doc["_id"]},
            {
                "$set": {
                    "status": "silent_failed",
                    "delivery.status": "silent_failed",
                    "aiAnalysis": analysis,
                    "updatedAt": now_dt,
                }
            },
        )
        if doc.get("jobId"):
            db["jobs"].update_one(
                {"_id": doc["jobId"], "Status": "Outreach Sent"},
                {"$set": {"deliveryStatus": "silent_failed", "updated_at": now_dt}},
            )
        updated += 1
    return updated


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Email thread tracker & AI scorer")
    ap.add_argument("--analyze-thread", help="Analyze & score one email_threads _id")
    ap.add_argument("--sweep-silent", action="store_true", help="Run silent-failure sweep")
    ap.add_argument("--user-id", help="Optional userId scope")
    args = ap.parse_args(argv)

    from mongo_client import get_db

    db = get_db()
    if db is None:
        print(json.dumps({"success": False, "error": "Database unavailable"}))
        return 1

    if args.analyze_thread:
        doc = db[COLLECTION].find_one({"_id": _to_oid(args.analyze_thread)})
        if not doc:
            print(json.dumps({"success": False, "error": "Thread not found"}))
            return 1
        analysis = analyze_and_score_thread(doc)
        new_status = outcome_to_thread_status(analysis["outcome"])
        if doc.get("status") == "sent" and analysis["outcome"] == "PENDING":
            new_status = "sent"
        db[COLLECTION].update_one(
            {"_id": doc["_id"]},
            {"$set": {"aiAnalysis": analysis, "status": new_status, "updatedAt": datetime.utcnow()}},
        )
        safe_analysis = {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in analysis.items()}
        print(json.dumps({"success": True, "threadId": str(doc["_id"]), "status": new_status, "aiAnalysis": safe_analysis}))
        return 0

    if args.sweep_silent:
        count = sweep_silent_failures(db, user_id=args.user_id)
        print(json.dumps({"success": True, "silentFailedMarked": count, "thresholdDays": silent_failure_days()}))
        return 0

    print(json.dumps({"success": False, "error": "Specify --analyze-thread or --sweep-silent"}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
