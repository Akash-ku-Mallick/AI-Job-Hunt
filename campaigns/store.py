"""Collection names, enrollment states, indexes and small shared helpers for campaigns.

Entities (all carry userId; every query is scoped by it):
  outreach_mailboxes    one per connected sender account: caps, send lease, IMAP sync cursor (credentials stay in
                        users.emailConfig)
  outreach_campaigns    steps (embedded, stable stepId) + settings (cap, window, timezone, approval)
  outreach_enrollments  one contact moving through one campaign; nextRunAt is the only schedule
  outreach_threads      one email thread per enrollment (subject, Message-ID chain)
  outreach_messages     every outbound and inbound email of a thread; idempotencyKey makes a step send once
  outreach_drafts       AI / template drafts for steps and replies, with approval status
  outreach_suppressions do-not-contact list (userId None = global, e.g. hard bounces)
  outreach_send_counters per-day counters for each mailbox and campaign (conditional $inc enforces caps)
  outreach_events       append-only log the analytics page aggregates
"""
import logging
from datetime import datetime

from bson import ObjectId

from automation.db import get_db  # noqa: F401 - re-exported; tests swap the db with automation.db.set_db

log = logging.getLogger("campaigns")

MAILBOXES = "outreach_mailboxes"
CAMPAIGNS = "outreach_campaigns"
ENROLLMENTS = "outreach_enrollments"
THREADS = "outreach_threads"
MESSAGES = "outreach_messages"
DRAFTS = "outreach_drafts"
SUPPRESSIONS = "outreach_suppressions"
COUNTERS = "outreach_send_counters"
EVENTS = "outreach_events"
TASKS = "outreach_tasks"
PROSPECT_SOURCES = "prospect_sources"
PROSPECT_SOURCE_RUNS = "prospect_source_runs"

# enrollment states
SCHEDULED = "scheduled"            # waiting for nextRunAt (first step or a follow-up)
AWAITING_APPROVAL = "awaiting_approval"
SENDING = "sending"
PAUSED_OOO = "paused_ooo"          # out-of-office reply; resumes at resumeAt
REPLIED = "replied"
COMPLETED = "completed"            # every step sent, no reply
BOUNCED = "bounced"
UNSUBSCRIBED = "unsubscribed"
STOPPED = "stopped"                # manual stop, suppressed, company replied, campaign archived
FAILED = "failed"

ACTIVE_STATES = (SCHEDULED, AWAITING_APPROVAL, SENDING, PAUSED_OOO)
FINAL_STATES = (REPLIED, COMPLETED, BOUNCED, UNSUBSCRIBED, STOPPED, FAILED)

CAMPAIGN_STATUSES = ("draft", "active", "paused", "completed", "archived")

# draft statuses
DRAFT_PENDING = "pending"          # waiting for the user's approval
DRAFT_APPROVED = "approved"
DRAFT_SENT = "sent"
DRAFT_REJECTED = "rejected"
DRAFT_STALE = "stale"              # the thread changed after it was written

DEFAULT_SETTINGS = {
    "dailyCap": 25,
    "timezone": "Asia/Kolkata",
    "window": {"days": [1, 2, 3, 4, 5], "start": "09:30", "end": "18:00"},  # ISO weekdays, Mon = 1
    "approval": "review_first_n",  # auto | review_first_n | review_all
    "reviewFirstN": 5,
    "stopOnCompanyReply": True,
    "requireVerified": True,
    "attachResume": False,
    "draftLeadMinutes": 720,       # write follow-up drafts this long before they are due
}

DEFAULT_MAILBOX_LIMITS = {"dailyCap": 40, "minGapSec": 90, "maxGapSec": 300}


def now():
    return datetime.utcnow()


def to_oid(value):
    if value is None or isinstance(value, ObjectId):
        return value
    try:
        return ObjectId(str(value))
    except Exception:
        return value


def ensure_indexes(db=None):
    db = db if db is not None else get_db()
    if db is None:
        return
    db[MAILBOXES].create_index([("userId", 1), ("email", 1)], unique=True)
    db[CAMPAIGNS].create_index([("userId", 1), ("status", 1)])
    db[ENROLLMENTS].create_index([("campaignId", 1), ("contactId", 1)], unique=True)
    # one active campaign per contact for each user
    db[ENROLLMENTS].create_index([("userId", 1), ("contactId", 1)], unique=True, name="one_active_per_contact",
                                 partialFilterExpression={"active": True})
    db[ENROLLMENTS].create_index([("state", 1), ("nextRunAt", 1)])
    db[ENROLLMENTS].create_index([("userId", 1), ("campaignId", 1), ("state", 1)])
    db[THREADS].create_index([("enrollmentId", 1)], unique=True)
    db[THREADS].create_index([("userId", 1), ("lastMessageAt", -1)])
    db[MESSAGES].create_index([("idempotencyKey", 1)], unique=True, name="send_once",
                              partialFilterExpression={"idempotencyKey": {"$type": "string"}})
    db[MESSAGES].create_index([("userId", 1), ("rfcMessageId", 1)])
    db[MESSAGES].create_index([("threadId", 1), ("at", 1)])
    db[MESSAGES].create_index([("status", 1), ("updatedAt", 1)])
    db[DRAFTS].create_index([("enrollmentId", 1), ("kind", 1), ("status", 1)])
    db[DRAFTS].create_index([("userId", 1), ("status", 1), ("createdAt", -1)])
    db[SUPPRESSIONS].create_index([("userId", 1), ("email", 1)])
    db[SUPPRESSIONS].create_index([("userId", 1), ("domain", 1)])
    db[EVENTS].create_index([("userId", 1), ("campaignId", 1), ("at", -1)])
    db[EVENTS].create_index([("userId", 1), ("type", 1), ("at", -1)])
    db[TASKS].create_index([("userId", 1), ("status", 1), ("dueAt", 1)])
    db[PROSPECT_SOURCES].create_index([("userId", 1), ("status", 1), ("updatedAt", -1)])
    db[PROSPECT_SOURCES].create_index([("status", 1), ("scheduleInterval", 1), ("nextRunAt", 1)])
    db[PROSPECT_SOURCE_RUNS].create_index([("userId", 1), ("sourceId", 1), ("startedAt", -1)])
    db["hr_contacts"].create_index([("intentTemperature", 1), ("icpScore", -1)])


def log_event(db, enrollment, type_, **meta):
    """Append an analytics event and bump the campaign's cached counter for the main types."""
    at = meta.pop("at", None) or now()
    doc = {"userId": enrollment.get("userId"), "campaignId": enrollment.get("campaignId"),
           "enrollmentId": enrollment.get("_id"), "contactId": enrollment.get("contactId"), "type": type_, "at": at}
    if meta:
        doc["meta"] = meta
    db[EVENTS].insert_one(doc)
    if type_ in ("enrolled", "sent", "bounced", "replied", "positive", "unsubscribed", "ooo", "completed"):
        db[CAMPAIGNS].update_one({"_id": enrollment.get("campaignId")}, {"$inc": {f"stats.{type_}": 1}})


def email_domain(email):
    email = (email or "").strip().lower()
    return email.split("@", 1)[1] if "@" in email else ""


def is_suppressed(db, user_id, email):
    """(True, reason) when the address or its domain is on the user's or the global do-not-contact list."""
    email = (email or "").strip().lower()
    domain = email_domain(email)
    flt = {"userId": {"$in": [to_oid(user_id), None]},
           "$or": [{"email": email}] + ([{"domain": domain}] if domain else [])}
    hit = db[SUPPRESSIONS].find_one(flt)
    return (True, hit.get("reason") or "suppressed") if hit else (False, "")


def suppress(db, user_id, email=None, domain=None, reason="manual"):
    key = {"userId": to_oid(user_id)}
    if email:
        key["email"] = email.strip().lower()
    if domain:
        key["domain"] = domain.strip().lower()
    db[SUPPRESSIONS].update_one(key, {"$set": {"reason": reason, "at": now()}}, upsert=True)
