"""The campaign engine: enrolling contacts, the scheduler tick, sending a step or a reply, and crash recovery.

The schedule lives only in MongoDB (enrollments.nextRunAt), so a restarted worker resumes where it stopped:
  - every tick claims due enrollments with a lease (find_one_and_update), so two workers never send the same step;
  - a message is written with status "sending" and a unique idempotencyKey before SMTP is called, so a step can
    never be sent twice;
  - reconcile() handles messages left in "sending" by a crash: it looks the Message-ID up in the Sent folder and
    either records the send or schedules it again;
  - overdue work after downtime goes out at the normal spacing and caps, never as a burst.
"""
import logging
import os
import re
import socket
from datetime import timedelta

from . import drafts as dr
from . import mailbox as mb
from . import schedule as sch
from . import transport
from .store import (ACTIVE_STATES, AWAITING_APPROVAL, CAMPAIGNS, COMPLETED, DEFAULT_SETTINGS, DRAFT_APPROVED,
                    DRAFT_PENDING, DRAFT_SENT, DRAFTS, ENROLLMENTS, FAILED, MESSAGES, PAUSED_OOO, SCHEDULED, SENDING,
                    STOPPED, TASKS, THREADS, BOUNCED, is_suppressed, log_event, now, suppress, to_oid)

log = logging.getLogger("campaigns")

LEASE_SEC = 300
MAX_ATTEMPTS = 3
RECONCILE_AFTER_SEC = 180
GIVE_UP_UNCONFIRMED_SEC = 6 * 3600
STEP_KINDS = ("email", "followup", "linkedin_note")
PLACEHOLDER_RE = re.compile(r"\[[^\[\]\n]{2,40}\]")  # [notice period]: the AI could not know it, the user must fill it in


def worker_id():
    return f"{socket.gethostname()}:{os.getpid()}"


def settings_of(campaign):
    s = dict(DEFAULT_SETTINGS)
    s.update({k: v for k, v in ((campaign or {}).get("settings") or {}).items() if v is not None})
    return s


def _is_dup(exc):
    return "duplicate" in type(exc).__name__.lower() or "E11000" in str(exc)


# --- enrolling ------------------------------------------------------------------------------------------

LABEL_ORDER = {"verified": 0, "likely": 1, "untested": 2, "unverifiable": 3, "invalid": 9}


def _label(status, catch_all=False):
    if status == "deliverable" and not catch_all:
        return "verified"
    if status in ("catch_all",) or catch_all:
        return "unverifiable"
    if status == "undeliverable":
        return "invalid"
    if status in ("likely", "risky"):
        return "likely"
    return "untested"


def pick_email(contact):
    """(email, label) of the best address on an hr_contacts record, or (None, None)."""
    options = []
    for item in contact.get("emails") or []:
        if item.get("email"):
            label = item.get("label") or _label(item.get("validationStatus"), item.get("isCatchAll"))
            options.append((LABEL_ORDER.get(label, 5), 0 if item.get("isPrimary") else 1, item["email"], label))
    for key in ("proEmail", "linkedinEmail"):
        if contact.get(key):
            label = contact.get("emailLabel") or _label(contact.get("verificationStatus"), contact.get("isCatchAll"))
            options.append((LABEL_ORDER.get(label, 5), 2, contact[key], label))
    options = [o for o in options if o[3] != "invalid"]
    if not options:
        return None, None
    best = sorted(options)[0]
    return best[2].strip().lower(), best[3]


def contact_snapshot(contact):
    return {"firstName": contact.get("firstName") or "", "lastName": contact.get("lastName") or "",
            "title": contact.get("job_title") or contact.get("occupation") or "",
            "company": contact.get("company_name") or "", "location": contact.get("location") or "",
            "linkedinUrl": contact.get("linkedinUrl") or ""}


def enroll(db, user_id, campaign_id, contact_ids):
    """Adds contacts to a campaign. Returns {enrolled, skipped: [{contactId, reason}]}."""
    uid, cid = to_oid(user_id), to_oid(campaign_id)
    campaign = db[CAMPAIGNS].find_one({"_id": cid, "userId": uid})
    if not campaign:
        raise ValueError("Campaign not found")
    if campaign.get("status") in ("archived", "completed"):
        raise ValueError(f"Campaign is {campaign['status']}")
    settings = settings_of(campaign)
    enrolled, skipped = 0, []
    t = now()
    for raw_id in contact_ids:
        contact_id = to_oid(raw_id)
        contact = db["hr_contacts"].find_one({"_id": contact_id})
        if not contact:
            skipped.append({"contactId": str(raw_id), "reason": "Contact not found"})
            continue
        email, label = pick_email(contact)
        if not email:
            skipped.append({"contactId": str(raw_id), "reason": "No usable email"})
            continue
        if settings.get("requireVerified") and label != "verified":
            skipped.append({"contactId": str(raw_id), "reason": f"Email is {label}, not verified"})
            continue
        hit, why = is_suppressed(db, uid, email)
        if hit:
            skipped.append({"contactId": str(raw_id), "reason": f"On the do-not-contact list ({why})"})
            continue
        doc = {"userId": uid, "campaignId": cid, "mailboxId": campaign.get("mailboxId"), "contactId": contact_id,
               "toEmail": email, "emailLabel": label, "contact": contact_snapshot(contact),
               "state": SCHEDULED, "active": True, "stepIndex": 0, "nextRunAt": t, "attempts": 0,
               "lease": {"owner": None, "until": None}, "createdAt": t, "updatedAt": t}
        try:
            doc["_id"] = db[ENROLLMENTS].insert_one(doc).inserted_id
        except Exception as e:
            if not _is_dup(e):
                raise
            same = db[ENROLLMENTS].find_one({"campaignId": cid, "contactId": contact_id})
            skipped.append({"contactId": str(raw_id),
                            "reason": "Already in this campaign" if same else "Already in another active campaign"})
            continue
        db["hr_user_interactions"].update_one(
            {"userId": uid, "contactId": contact_id},
            {"$set": {"prospectStatus": "in_campaign", "activeEnrollmentId": doc["_id"], "updatedAt": t},
             "$setOnInsert": {"createdAt": t}}, upsert=True)
        log_event(db, doc, "enrolled")
        enrolled += 1
    return {"enrolled": enrolled, "skipped": skipped}


# --- state changes --------------------------------------------------------------------------------------

def _release(db, enrollment, owner, **fields):
    fields.update({"lease": {"owner": None, "until": None}, "updatedAt": now()})
    db[ENROLLMENTS].update_one({"_id": enrollment["_id"], "lease.owner": owner}, {"$set": fields})


def finish(db, enrollment, state, reason=None, owner=None):
    """Moves an enrollment to a final state (frees the contact for another campaign)."""
    fields = {"state": state, "active": False, "stoppedReason": reason, "nextRunAt": None,
              "lease": {"owner": None, "until": None}, "updatedAt": now(), "endedAt": now()}
    db[ENROLLMENTS].update_one({"_id": enrollment["_id"]}, {"$set": fields})
    db["hr_user_interactions"].update_one(
        {"userId": enrollment["userId"], "contactId": enrollment["contactId"]},
        {"$set": {"prospectStatus": {"replied": "replied", "unsubscribed": "do_not_contact",
                                     "bounced": "bounced"}.get(state, "contacted"),
                  "activeEnrollmentId": None, "updatedAt": now()}})
    dr.mark_stale(db, enrollment["_id"])
    if state == COMPLETED:
        log_event(db, enrollment, "completed")
    elif state in (STOPPED, FAILED):
        log_event(db, enrollment, state, reason=reason)


def claim(db, enrollment_id, owner, at=None):
    at = at or now()
    return db[ENROLLMENTS].find_one_and_update(
        {"_id": enrollment_id, "state": SCHEDULED, "nextRunAt": {"$lte": at},
         "$or": [{"lease.until": None}, {"lease.until": {"$lte": at}}]},
        {"$set": {"lease": {"owner": owner, "until": at + timedelta(seconds=LEASE_SEC)}}},
        return_document=True)


# --- drafts for steps -----------------------------------------------------------------------------------

def reviewed_count(db, campaign):
    """Step drafts of this campaign the user approved by hand (the dashboard sets approvedAt)."""
    return db[DRAFTS].count_documents({"campaignId": campaign["_id"], "approvedAt": {"$exists": True},
                                       "kind": {"$in": list(STEP_KINDS)}})


def _needs_review(db, campaign, settings):
    mode = settings.get("approval")
    if mode == "review_all":
        return True
    if mode == "review_first_n":
        return reviewed_count(db, campaign) < int(settings.get("reviewFirstN") or 0)
    return False


def release_reviewed(db, campaign, at=None):
    """Once the first N drafts were approved by hand, the drafts still waiting go out without review."""
    settings = settings_of(campaign)
    if settings.get("approval") != "review_first_n" or _needs_review(db, campaign, settings):
        return 0
    at = at or now()
    n = 0
    for e in db[ENROLLMENTS].find({"campaignId": campaign["_id"], "state": AWAITING_APPROVAL}):
        db[DRAFTS].update_many({"enrollmentId": e["_id"], "status": DRAFT_PENDING, "kind": {"$in": list(STEP_KINDS)}},
                               {"$set": {"status": DRAFT_APPROVED, "autoApproved": True, "updatedAt": now()}})
        db[ENROLLMENTS].update_one({"_id": e["_id"], "state": AWAITING_APPROVAL},
                                   {"$set": {"state": SCHEDULED, "nextRunAt": at, "updatedAt": now()}})
        n += 1
    return n


def _thread_of(db, enrollment):
    return db[THREADS].find_one({"enrollmentId": enrollment["_id"]})


def step_draft(db, enrollment, campaign, step_index, user=None, create=True):
    """The current draft for this step: an approved/pending one that is still valid, or a newly written one."""
    thread = _thread_of(db, enrollment)
    existing = db[DRAFTS].find_one({"enrollmentId": enrollment["_id"], "stepIndex": step_index,
                                    "kind": {"$in": list(STEP_KINDS)},
                                    "status": {"$in": [DRAFT_PENDING, DRAFT_APPROVED]}}, sort=[("createdAt", -1)])
    if existing and dr.is_stale(existing, thread) and not existing.get("editedByUser"):
        db[DRAFTS].update_one({"_id": existing["_id"]}, {"$set": {"status": "stale", "updatedAt": now()}})
        existing = None
    if existing or not create:
        return existing
    user = user or db["users"].find_one({"_id": enrollment["userId"]}) or {}
    step = campaign["steps"][step_index]
    written = dr.write_step(db, enrollment, campaign, step, step_index, thread, user)
    status = DRAFT_PENDING if _needs_review(db, campaign, settings_of(campaign)) else DRAFT_APPROVED
    return dr.save(db, enrollment, written, status, step=step, step_index=step_index, thread=thread)


def prepare_drafts(db, user_id=None, at=None, limit=20):
    """Writes drafts ahead of time (draftLeadMinutes) so steps that need review can be approved before they are due."""
    at = at or now()
    flt = {"state": SCHEDULED, "nextRunAt": {"$lte": at + timedelta(days=2)}}
    if user_id is not None:
        flt["userId"] = to_oid(user_id)
    done = 0
    campaigns = {}
    for e in db[ENROLLMENTS].find(flt).sort("nextRunAt", 1).limit(limit * 5):
        c = campaigns.get(e["campaignId"]) or db[CAMPAIGNS].find_one({"_id": e["campaignId"]})
        campaigns[e["campaignId"]] = c
        if not c or c.get("status") != "active" or e.get("stepIndex", 0) >= len(c.get("steps") or []):
            continue
        lead = timedelta(minutes=int(settings_of(c).get("draftLeadMinutes") or 0))
        if e["nextRunAt"] > at + lead:
            continue
        if not db[DRAFTS].find_one({"enrollmentId": e["_id"], "stepIndex": e.get("stepIndex", 0),
                                    "status": {"$in": [DRAFT_PENDING, DRAFT_APPROVED]}}):
            step_draft(db, e, c, e.get("stepIndex", 0))
            done += 1
            if done >= limit:
                break
    return done


# --- sending --------------------------------------------------------------------------------------------

def _ensure_thread(db, enrollment, subject, mailbox_id):
    db[THREADS].update_one(
        {"enrollmentId": enrollment["_id"]},
        {"$setOnInsert": {"userId": enrollment["userId"], "campaignId": enrollment["campaignId"],
                          "contactId": enrollment["contactId"], "mailboxId": mailbox_id,
                          "toEmail": enrollment["toEmail"], "contact": enrollment.get("contact"),
                          "subject": subject, "references": [], "lastRfcMessageId": None, "lastMessageId": None,
                          "unread": 0, "status": "open", "createdAt": now(), "lastMessageAt": now()}},
        upsert=True)
    return db[THREADS].find_one({"enrollmentId": enrollment["_id"]})


def _record_sent(db, message, thread, enrollment, draft):
    t = now()
    db[MESSAGES].update_one({"_id": message["_id"]}, {"$set": {"status": "sent", "at": t, "sentAt": t, "updatedAt": t}})
    refs = list(thread.get("references") or [])
    if message["rfcMessageId"] not in refs:
        refs.append(message["rfcMessageId"])
    db[THREADS].update_one({"_id": thread["_id"]}, {"$set": {
        "references": refs[-30:], "lastRfcMessageId": message["rfcMessageId"], "lastMessageId": message["_id"],
        "lastMessageAt": t, "lastOutboundAt": t}})
    if draft:
        db[DRAFTS].update_one({"_id": draft["_id"]}, {"$set": {"status": DRAFT_SENT, "messageId": message["_id"],
                                                               "updatedAt": t}})
    db["hr_user_interactions"].update_one(
        {"userId": enrollment["userId"], "contactId": enrollment["contactId"]},
        {"$set": {"emailSent": True, "lastEmailSentDate": t.strftime("%Y-%m-%d"),
                  "lastEmailSentTimestamp": t.isoformat(), "updatedAt": t},
         "$push": {"sentEmailsHistory": {"to": enrollment["toEmail"], "subject": message["subject"],
                                         "sentAt": t.isoformat(), "via": "campaign",
                                         "campaignId": str(enrollment["campaignId"])}}},
        upsert=True)
    db["activity_logs"].insert_one({
        "userId": enrollment["userId"], "type": "EMAIL_SENT", "title": f"Campaign email sent to {enrollment['toEmail']}",
        "description": f"{message['kind'].capitalize()} - {message['subject']}",
        "metadata": {"recipientEmail": enrollment["toEmail"], "campaignId": str(enrollment["campaignId"]),
                     "enrollmentId": str(enrollment["_id"]), "kind": message["kind"],
                     "messageId": message.get("rfcMessageId")},
        "color": "emerald", "timestamp": t})
    try:
        import email_tracker
        email_tracker.record_outbound_email(
            db, user_id=enrollment["userId"], from_email=message.get("from") or "",
            to_emails=[enrollment["toEmail"]], subject=message.get("subject") or "",
            body_text=message.get("bodyText") or "", message_id=message.get("rfcMessageId") or "",
            in_reply_to=message.get("inReplyTo"), references=message.get("references"),
            source="campaign", company=(enrollment.get("contact") or {}).get("company") or "",
            job_title=(enrollment.get("contact") or {}).get("title") or "",
            contact_id=enrollment.get("contactId"), sent_at=t,
        )
    except Exception:
        pass


def _after_step_sent(db, enrollment, campaign, step_index, owner=None):
    steps = campaign.get("steps") or []
    nxt = step_index + 1
    log_event(db, enrollment, "sent", stepIndex=step_index)
    if nxt < len(steps):
        when = sch.add_business_delay(now(), steps[nxt], settings_of(campaign))
        db[ENROLLMENTS].update_one({"_id": enrollment["_id"]}, {"$set": {
            "state": SCHEDULED, "stepIndex": nxt, "nextRunAt": when, "attempts": 0, "lastError": None,
            "lastSentAt": now(), "lease": {"owner": None, "until": None}, "updatedAt": now()}})
    else:
        db[ENROLLMENTS].update_one({"_id": enrollment["_id"]}, {"$set": {"stepIndex": nxt, "lastSentAt": now()}})
        finish(db, enrollment, COMPLETED, "All steps sent")


def deliver(db, enrollment, draft, kind, cfg, sender_name, mailbox, in_reply_to_rfc=None, attachment=None,
            idempotency_key=None):
    """Writes the message (status sending) then sends it by SMTP. Returns (ok, message_doc_or_reason).
    Raises nothing; a refused recipient comes back as (False, "bounce: ...")."""
    thread = _ensure_thread(db, enrollment, draft.get("subject") or "", mailbox["_id"])
    first = not thread.get("lastRfcMessageId")
    subject = draft.get("subject") if first else transport.reply_subject(thread.get("subject"))
    rfc_id = transport.new_message_id(cfg["email"])
    parent = in_reply_to_rfc or thread.get("lastRfcMessageId")
    refs = list(thread.get("references") or [])
    if in_reply_to_rfc and in_reply_to_rfc not in refs:
        refs.append(in_reply_to_rfc)
    msg_doc = {"userId": enrollment["userId"], "campaignId": enrollment["campaignId"], "enrollmentId": enrollment["_id"],
               "threadId": thread["_id"], "mailboxId": mailbox["_id"], "direction": "out", "kind": kind,
               "stepIndex": draft.get("stepIndex"), "draftId": draft.get("_id"),
               "idempotencyKey": idempotency_key or f"draft:{draft['_id']}",
               "rfcMessageId": rfc_id, "inReplyTo": parent, "references": refs,
               "from": cfg["email"].lower(), "to": [enrollment["toEmail"]], "subject": subject,
               "bodyText": draft["body"], "status": "sending", "createdAt": now(), "updatedAt": now()}
    try:
        msg_doc["_id"] = db[MESSAGES].insert_one(msg_doc).inserted_id
    except Exception as e:
        if _is_dup(e):
            return False, "already sent or being sent"
        raise
    mime = transport.build_message(cfg["email"], sender_name, enrollment["toEmail"], subject, draft["body"], rfc_id,
                                   in_reply_to=parent, references=refs, attachment=attachment)
    try:
        transport.smtp_send(cfg, mime)
    except transport.PermanentSendError as e:
        db[MESSAGES].update_one({"_id": msg_doc["_id"]}, {"$set": {"status": "bounced", "error": str(e)[:500],
                                                                   "updatedAt": now()}})
        return False, f"bounce: {e}"
    except Exception as e:  # noqa: BLE001 - network / auth problems: retried later
        db[MESSAGES].update_one({"_id": msg_doc["_id"]}, {"$set": {
            "status": "failed", "error": str(e)[:500], "updatedAt": now(),
            "idempotencyKey": f"{msg_doc['idempotencyKey']}:failed:{msg_doc['_id']}"}})
        return False, f"send failed: {e}"
    _record_sent(db, msg_doc, thread, enrollment, draft)
    return True, msg_doc


def _attachment(db, enrollment, campaign, step_index):
    if step_index != 0 or not settings_of(campaign).get("attachResume"):
        return None
    try:
        from automation import outreach as ao
        user = db["users"].find_one({"_id": enrollment["userId"]})
        return ao.load_resume_attachment(user, ao.is_primary_user(enrollment["userId"], db))
    except Exception as e:  # noqa: BLE001
        log.warning("Resume attachment unavailable: %s", e)
        return None


def process(db, enrollment, campaign, owner, at=None):
    """One due enrollment. Returns a short outcome string (for logs and tests)."""
    at = at or now()
    e = claim(db, enrollment["_id"], owner, at)
    if not e:
        return "not claimed"
    settings = settings_of(campaign)
    steps = campaign.get("steps") or []
    idx = int(e.get("stepIndex") or 0)
    if idx >= len(steps):
        finish(db, e, COMPLETED, "All steps sent")
        return "completed"
    hit, why = is_suppressed(db, e["userId"], e["toEmail"])
    if hit:
        finish(db, e, STOPPED, f"Do-not-contact: {why}")
        return "suppressed"
    if not sch.in_window(at, settings):
        start = sch.next_window_start(at, settings)
        _release(db, e, owner, nextRunAt=start + timedelta(seconds=sch.jitter_seconds(0, 600)))
        return "outside window"
    step = steps[idx]

    if step.get("type") == "linkedin_task":
        draft = step_draft(db, e, campaign, idx)
        db[TASKS].insert_one({"userId": e["userId"], "campaignId": e["campaignId"], "enrollmentId": e["_id"],
                              "contactId": e["contactId"], "type": "linkedin_note", "stepIndex": idx,
                              "linkedinUrl": (e.get("contact") or {}).get("linkedinUrl"), "contact": e.get("contact"),
                              "draftId": draft["_id"], "body": draft["body"], "status": "open", "dueAt": at,
                              "createdAt": at})
        log_event(db, e, "task_created", stepIndex=idx)
        steps_left = idx + 1 < len(steps)
        if steps_left:
            db[ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {
                "stepIndex": idx + 1, "nextRunAt": sch.add_business_delay(at, steps[idx + 1], settings),
                "lease": {"owner": None, "until": None}, "updatedAt": now()}})
        else:
            finish(db, e, COMPLETED, "All steps done")
        return "task created"

    draft = step_draft(db, e, campaign, idx)
    if draft["status"] == DRAFT_PENDING:
        _release(db, e, owner, state=AWAITING_APPROVAL, pendingDraftId=draft["_id"])
        return "awaiting approval"

    cfg, sender_name = mb.user_email_config(db, e["userId"])
    if not mb.smtp_ready(cfg):
        _release(db, e, owner, nextRunAt=at + timedelta(minutes=30), lastError="No email settings for this user")
        return "no smtp"
    mailbox = db[mb.MAILBOXES].find_one({"_id": e.get("mailboxId")}) if e.get("mailboxId") else None
    if not mailbox or mailbox.get("email") != cfg["email"].strip().lower():
        mailbox = mb.get_or_create(db, e["userId"], cfg)
    slot = mb.claim_send_slot(db, mailbox["_id"], owner, at)
    if not slot:
        mbox = db[mb.MAILBOXES].find_one({"_id": mailbox["_id"]}) or {}
        wait_until = (mbox.get("send") or {}).get("nextSendAt") or at + timedelta(seconds=60)
        _release(db, e, owner, nextRunAt=max(wait_until, at + timedelta(seconds=15)))
        return "mailbox busy"
    keys, reason = mb.reserve_send(db, slot, campaign, at)
    if not keys:
        mb.finish_send_slot(db, slot, owner, sent=False)
        _release(db, e, owner, nextRunAt=sch.next_window_start(at, settings, after_today=True), lastError=reason)
        return "cap reached"

    db[ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {"state": SENDING, "updatedAt": now()}})
    ok, result = deliver(db, e, draft, "initial" if idx == 0 else "followup", cfg, sender_name, slot,
                         attachment=_attachment(db, e, campaign, idx), idempotency_key=f"step:{e['_id']}:{idx}")
    mb.finish_send_slot(db, slot, owner, sent=ok)
    if ok:
        _after_step_sent(db, e, campaign, idx, owner)
        return "sent"
    for key in keys:
        mb.release(db, key)
    if result.startswith("bounce"):
        finish(db, e, BOUNCED, result[:300])
        suppress(db, None, email=e["toEmail"], reason="bounce")
        log_event(db, e, "bounced", stepIndex=idx)
        return "bounced"
    if result == "already sent or being sent":
        _release(db, e, owner, state=SENDING)  # reconcile() decides
        return "duplicate"
    attempts = int(e.get("attempts") or 0) + 1
    if attempts >= MAX_ATTEMPTS:
        finish(db, e, FAILED, result[:300])
        return "failed"
    _release(db, e, owner, state=SCHEDULED, attempts=attempts, lastError=result[:300],
             nextRunAt=at + timedelta(minutes=5 * attempts))
    return "retry"


def resume_ooo(db, at=None, user_id=None):
    at = at or now()
    flt = {"state": PAUSED_OOO, "resumeAt": {"$lte": at}}
    if user_id is not None:
        flt["userId"] = to_oid(user_id)
    n = 0
    for e in db[ENROLLMENTS].find(flt):
        db[ENROLLMENTS].update_one({"_id": e["_id"], "state": PAUSED_OOO},
                                   {"$set": {"state": SCHEDULED, "nextRunAt": at, "updatedAt": now()}})
        n += 1
    return n


def tick(db, owner=None, user_id=None, at=None, limit=50):
    """One scheduler pass over every due enrollment of active campaigns. Returns {outcome: count}."""
    owner = owner or worker_id()
    at = at or now()
    resume_ooo(db, at, user_id)
    cflt = {"status": "active", "settings.approval": "review_first_n"}
    if user_id is not None:
        cflt["userId"] = to_oid(user_id)
    for c in db[CAMPAIGNS].find(cflt):
        release_reviewed(db, c, at)
    try:
        prepare_drafts(db, user_id, at)
    except Exception:  # noqa: BLE001
        log.exception("prepare_drafts failed")
    flt = {"state": SCHEDULED, "nextRunAt": {"$lte": at}}
    if user_id is not None:
        flt["userId"] = to_oid(user_id)
    outcomes = {}
    campaigns = {}
    busy_mailboxes = set()
    for e in db[ENROLLMENTS].find(flt).sort("nextRunAt", 1).limit(limit):
        if e.get("mailboxId") in busy_mailboxes:
            continue
        c = campaigns.get(e["campaignId"])
        if c is None:
            c = db[CAMPAIGNS].find_one({"_id": e["campaignId"]}) or {}
            campaigns[e["campaignId"]] = c
        if c.get("status") != "active":
            continue
        try:
            out = process(db, e, c, owner, at)
        except Exception as ex:  # noqa: BLE001 - one bad enrollment must not stop the others
            log.exception("Enrollment %s failed", e["_id"])
            db[ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {"lastError": str(ex)[:300],
                                                                    "lease": {"owner": None, "until": None},
                                                                    "nextRunAt": at + timedelta(minutes=10)}})
            out = "error"
        if out in ("sent", "mailbox busy", "cap reached"):
            busy_mailboxes.add(e.get("mailboxId"))  # one email per mailbox per pass; the gap does the rest
        if out == "sent":
            c = db[CAMPAIGNS].find_one({"_id": e["campaignId"]}) or c  # fresh stats for review_first_n
            campaigns[e["campaignId"]] = c
        outcomes[out] = outcomes.get(out, 0) + 1
    return outcomes


# --- manual sends (replies from the Inbox) --------------------------------------------------------------

def send_reply(db, user_id, draft_id):
    """Sends an approved reply draft in its thread. Replies to people who answered don't count against caps."""
    uid = to_oid(user_id)
    draft = db[DRAFTS].find_one({"_id": to_oid(draft_id), "userId": uid})
    if not draft or draft.get("kind") != "reply":
        return {"success": False, "error": "Reply draft not found"}
    if draft.get("status") not in (DRAFT_PENDING, DRAFT_APPROVED):
        return {"success": False, "error": f"Draft is {draft.get('status')}"}
    holes = PLACEHOLDER_RE.findall(draft.get("body") or "")
    if holes:
        return {"success": False, "error": f"Fill in {', '.join(holes[:3])} before sending"}
    e = db[ENROLLMENTS].find_one({"_id": draft["enrollmentId"], "userId": uid})
    inbound = db[MESSAGES].find_one({"_id": draft.get("inReplyToMessageId")}) if draft.get("inReplyToMessageId") else None
    cfg, sender_name = mb.user_email_config(db, uid)
    if not mb.smtp_ready(cfg):
        return {"success": False, "error": "No email settings for this user"}
    mailbox = mb.get_or_create(db, uid, cfg)
    if inbound and inbound.get("from"):
        e = dict(e, toEmail=inbound["from"])  # answer whoever wrote (a colleague may reply instead)
    ok, res = deliver(db, e, draft, "reply", cfg, sender_name, mailbox,
                      in_reply_to_rfc=(inbound or {}).get("rfcMessageId"), idempotency_key=f"draft:{draft['_id']}")
    if not ok:
        return {"success": False, "error": res}
    db[THREADS].update_one({"_id": res["threadId"]}, {"$set": {"unread": 0}})
    log_event(db, e, "reply_sent")
    return {"success": True, "messageId": str(res["_id"])}


def regenerate_step_draft(db, user_id, enrollment_id):
    e = db[ENROLLMENTS].find_one({"_id": to_oid(enrollment_id), "userId": to_oid(user_id)})
    if not e or e.get("state") not in ACTIVE_STATES:
        return {"success": False, "error": "Enrollment is not active"}
    campaign = db[CAMPAIGNS].find_one({"_id": e["campaignId"]})
    idx = int(e.get("stepIndex") or 0)
    if not campaign or idx >= len(campaign.get("steps") or []):
        return {"success": False, "error": "No step left"}
    db[DRAFTS].update_many({"enrollmentId": e["_id"], "stepIndex": idx,
                            "status": {"$in": [DRAFT_PENDING, DRAFT_APPROVED]}},
                           {"$set": {"status": "rejected", "updatedAt": now()}})
    d = step_draft(db, e, campaign, idx)
    return {"success": True, "draftId": str(d["_id"]), "subject": d["subject"], "body": d["body"], "source": d["source"]}


def regenerate_reply_draft(db, user_id, thread_id):
    uid = to_oid(user_id)
    thread = db[THREADS].find_one({"_id": to_oid(thread_id), "userId": uid})
    if not thread:
        return {"success": False, "error": "Thread not found"}
    inbound = db[MESSAGES].find_one({"threadId": thread["_id"], "direction": "in"}, sort=[("at", -1)])
    if not inbound:
        return {"success": False, "error": "No reply to answer yet"}
    e = db[ENROLLMENTS].find_one({"_id": thread["enrollmentId"]})
    campaign = db[CAMPAIGNS].find_one({"_id": thread["campaignId"]}) or {}
    db[DRAFTS].update_many({"threadId": thread["_id"], "kind": "reply", "status": {"$in": [DRAFT_PENDING, DRAFT_APPROVED]}},
                           {"$set": {"status": "rejected", "updatedAt": now()}})
    user = db["users"].find_one({"_id": uid}) or {}
    written = dr.write_reply(db, e, campaign, thread, inbound, user)
    d = dr.save(db, e, written, DRAFT_PENDING, thread=thread, in_reply_to_message=inbound)
    return {"success": True, "draftId": str(d["_id"]), "subject": d["subject"], "body": d["body"], "source": d["source"]}


# --- crash recovery -------------------------------------------------------------------------------------

def _sent_checker_for(db, user_id):
    """fn(message_id) -> True / False / None (could not check), using the user's IMAP Sent folder."""
    cfg, _ = mb.user_email_config(db, user_id)
    settings = mb.imap_settings(cfg)
    if not settings:
        return lambda _mid: None

    def check(message_id):
        try:
            with transport.Imap(*settings) as imap:
                return imap.find_by_message_id(message_id)
        except Exception as e:  # noqa: BLE001
            log.warning("Sent-folder check failed: %s", e)
            return None
    return check


def reconcile(db, at=None, checker_factory=None):
    """Settles messages a crash left in 'sending' and enrollments stuck in SENDING. Safe to run any time."""
    at = at or now()
    checker_factory = checker_factory or _sent_checker_for
    checkers = {}
    out = {"confirmed": 0, "rescheduled": 0, "unconfirmed": 0, "failed": 0, "unstuck": 0}
    for m in db[MESSAGES].find({"status": "sending", "updatedAt": {"$lte": at - timedelta(seconds=RECONCILE_AFTER_SEC)}}):
        check = checkers.get(m["userId"]) or checker_factory(db, m["userId"])
        checkers[m["userId"]] = check
        found = check(m["rfcMessageId"])
        e = db[ENROLLMENTS].find_one({"_id": m["enrollmentId"]})
        draft = db[DRAFTS].find_one({"_id": m.get("draftId")}) if m.get("draftId") else None
        if found:
            thread = db[THREADS].find_one({"_id": m["threadId"]})
            _record_sent(db, m, thread, e, draft)
            if m.get("kind") in ("initial", "followup") and e:
                c = db[CAMPAIGNS].find_one({"_id": e["campaignId"]}) or {}
                _after_step_sent(db, e, c, int(m.get("stepIndex") or 0))
            out["confirmed"] += 1
        elif found is False:
            db[MESSAGES].update_one({"_id": m["_id"]}, {"$set": {
                "status": "abandoned", "updatedAt": now(),
                "idempotencyKey": f"{m.get('idempotencyKey')}:abandoned:{m['_id']}"}})
            if e and e.get("state") == SENDING:
                db[ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {
                    "state": SCHEDULED, "nextRunAt": at, "lease": {"owner": None, "until": None}, "updatedAt": now()}})
            out["rescheduled"] += 1
        elif m["updatedAt"] <= at - timedelta(seconds=GIVE_UP_UNCONFIRMED_SEC):
            db[MESSAGES].update_one({"_id": m["_id"]}, {"$set": {"status": "unknown", "updatedAt": now()}})
            if e and e.get("state") == SENDING:
                finish(db, e, FAILED, "Could not confirm whether the email was sent; check your Sent folder")
            out["failed"] += 1
        else:
            out["unconfirmed"] += 1
    # SENDING without a 'sending' message: the crash came before the message was written
    for e in db[ENROLLMENTS].find({"state": SENDING, "updatedAt": {"$lte": at - timedelta(seconds=LEASE_SEC)}}):
        if not db[MESSAGES].find_one({"enrollmentId": e["_id"], "status": "sending"}):
            db[ENROLLMENTS].update_one({"_id": e["_id"], "state": SENDING}, {"$set": {
                "state": SCHEDULED, "nextRunAt": at, "lease": {"owner": None, "until": None}, "updatedAt": now()}})
            out["unstuck"] += 1
    return out
