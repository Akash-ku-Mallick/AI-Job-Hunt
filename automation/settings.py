"""automation_settings: defaults, load/save, active hours, daily email count and company dedupe."""
import copy
import os
from datetime import datetime, timedelta, timezone

from bson import ObjectId

from .db import get_db

SETTINGS = "automation_settings"
QUEUE = "automation_queue"
COMMANDS = "automation_commands"
RUNS = "automation_runs"
DEFAULT_COMMAND_TTL_SECONDS = 900
VALID_SOURCES = ("linkedin", "indeed", "hirist", "naukri", "wellfound", "greenhouse")
DEDUPE_DAYS = 30
MIN_INTERVAL_MINUTES = 30

DEFAULTS = {
    "enabled": False,
    "intervalMinutes": 180,
    "sources": ["linkedin", "indeed", "naukri"],
    "activeHours": {"start": "09:00", "end": "21:00"},
    "maxJobsPerRun": 25,
    "dailyEmailCap": 12,
    "autoSend": {"enabled": True, "minScore": 85, "requireVerified": True},
    "paused": False,
    "emailWriting": "ai",  # "ai": outreach_writer writes each email; "template": the saved template / default
}
EMAIL_WRITING_MODES = ("ai", "template")
AI_SOURCES = ("ai", "repaired")
AI_REVIEW_FIRST = 10  # AI-written emails are only auto-sent after the user has sent this many of them


def to_oid(value):
    if value is None or isinstance(value, ObjectId):
        return value
    return ObjectId(str(value))


def _merge(defaults, stored):
    out = copy.deepcopy(defaults)
    for k, v in (stored or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = {**out[k], **{kk: vv for kk, vv in v.items() if vv is not None}}
        elif v is not None:
            out[k] = v
    return out


def normalize(settings):
    """Applies defaults and clamps values that would break the worker."""
    s = _merge(DEFAULTS, settings)
    try:
        s["intervalMinutes"] = max(MIN_INTERVAL_MINUTES, int(s["intervalMinutes"]))
    except (TypeError, ValueError):
        s["intervalMinutes"] = DEFAULTS["intervalMinutes"]
    for key in ("maxJobsPerRun", "dailyEmailCap"):
        try:
            s[key] = max(0, int(s[key]))
        except (TypeError, ValueError):
            s[key] = DEFAULTS[key]
    if s.get("emailWriting") not in EMAIL_WRITING_MODES:
        s["emailWriting"] = DEFAULTS["emailWriting"]
    sources = [str(x).lower().strip() for x in (s.get("sources") or [])]
    sources = [x for x in sources if x in VALID_SOURCES]
    s["sources"] = sources or list(DEFAULTS["sources"])
    return s


def load_settings(user_id, db=None):
    db = db if db is not None else get_db()
    stored = db[SETTINGS].find_one({"userId": to_oid(user_id)}) if db is not None else None
    s = normalize(stored or {})
    s["userId"] = to_oid(user_id)
    return s


def save_settings(user_id, fields, db=None):
    """$set the given fields (worker-owned: lastRun*, nextRunAt, telegramOffset, paused)."""
    db = db if db is not None else get_db()
    if db is None:
        return
    fields = dict(fields)
    fields["updatedAt"] = datetime.utcnow()
    db[SETTINGS].update_one({"userId": to_oid(user_id)},
                            {"$set": fields, "$setOnInsert": {"userId": to_oid(user_id)}}, upsert=True)


def enabled_user_ids(db=None):
    db = db if db is not None else get_db()
    if db is None:
        return []
    return [d["userId"] for d in db[SETTINGS].find({"enabled": True}, {"userId": 1}) if d.get("userId")]


# --- commands -------------------------------------------------------------------------------------

def command_ttl_seconds():
    """AUTOMATION_COMMAND_TTL_SECONDS (default 900): an unconsumed command older than this is never run."""
    try:
        return max(30, int(float(os.environ.get("AUTOMATION_COMMAND_TTL_SECONDS", DEFAULT_COMMAND_TTL_SECONDS))))
    except (TypeError, ValueError):
        return DEFAULT_COMMAND_TTL_SECONDS


def command_expired(cmd, now=None):
    """True for a command that waited longer than the TTL (or has no usable createdAt)."""
    created = (cmd or {}).get("createdAt")
    if not isinstance(created, datetime):
        return True
    return ((now or datetime.utcnow()) - created).total_seconds() > command_ttl_seconds()


def expire_commands(db=None, user_id=None, now=None):
    """Marks every unconsumed command older than the TTL as consumed with result "expired" (it is
    never executed) and closes the queued run document it points to. Returns the expired commands."""
    db = db if db is not None else get_db()
    if db is None:
        return []
    now = now or datetime.utcnow()
    flt = {"consumedAt": None}
    if user_id is not None:
        flt["userId"] = to_oid(user_id)
    expired = []
    for cmd in list(db[COMMANDS].find(flt)):
        if not command_expired(cmd, now):
            continue
        res = db[COMMANDS].update_one({"_id": cmd["_id"], "consumedAt": None},
                                      {"$set": {"consumedAt": now, "result": "expired"}})
        if not getattr(res, "matched_count", 0):
            continue
        expired.append(cmd)
        if cmd.get("runId") is not None:
            db[RUNS].update_one(
                {"_id": cmd["runId"], "status": "queued"},
                {"$set": {"status": "expired", "phase": "done", "finishedAt": now, "updatedAt": now,
                          "phaseDetail": f"Not started: the worker did not pick the command up within "
                                         f"{command_ttl_seconds()} s"}})
    return expired


def pending_command_count(user_id, db=None, now=None):
    """Unconsumed commands that are still inside the TTL."""
    db = db if db is not None else get_db()
    if db is None:
        return 0
    cutoff = (now or datetime.utcnow()) - timedelta(seconds=command_ttl_seconds())
    return db[COMMANDS].count_documents({"userId": to_oid(user_id), "consumedAt": None,
                                         "createdAt": {"$gte": cutoff}})


# --- time helpers ---------------------------------------------------------------------------------

def _minutes(hhmm, fallback):
    try:
        h, m = str(hhmm).strip().split(":")
        h, m = int(h), int(m)
        if 0 <= h <= 24 and 0 <= m < 60:
            return min(h * 60 + m, 24 * 60)
    except (ValueError, AttributeError):
        pass
    return fallback


def in_active_hours(settings, now=None):
    """`now` is local time. A window whose end is before its start crosses midnight
    (e.g. 22:00-02:00). start == end means always active."""
    now = now or datetime.now()
    hours = (settings or {}).get("activeHours") or DEFAULTS["activeHours"]
    start = _minutes(hours.get("start"), 9 * 60)
    end = _minutes(hours.get("end"), 21 * 60)
    t = now.hour * 60 + now.minute
    if start == end:
        return True
    if start < end:
        return start <= t < end
    return t >= start or t < end


def local_day_start_utc(now_local=None):
    """Today's local midnight as a naive UTC datetime (the DB stores naive UTC)."""
    now_local = now_local or datetime.now()
    midnight = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    return midnight.astimezone().astimezone(timezone.utc).replace(tzinfo=None)


def sent_today_count(user_id, db=None, now_local=None):
    """Emails the worker sent for this user since local midnight."""
    db = db if db is not None else get_db()
    if db is None:
        return 0
    return db[QUEUE].count_documents({"userId": to_oid(user_id), "status": "sent",
                                      "sentAt": {"$gte": local_day_start_utc(now_local)}})


def company_key(company):
    try:
        from mongo_client import normalize_company_name
        return normalize_company_name(company or "")
    except Exception:
        return (company or "").lower().strip()


def company_recently_contacted(user_id, company, db=None, days=DEDUPE_DAYS, exclude_item_id=None, now=None):
    """True when this user emailed the company in the last `days` days (worker queue or job outreach)."""
    db = db if db is not None else get_db()
    key = company_key(company)
    if db is None or not key:
        return False
    cutoff = (now or datetime.utcnow()) - timedelta(days=days)
    q = {"userId": to_oid(user_id), "status": "sent", "normalizedCompany": key, "sentAt": {"$gte": cutoff}}
    if exclude_item_id is not None:
        q["_id"] = {"$ne": exclude_item_id}
    if db[QUEUE].count_documents(q):
        return True
    # lastOutreachDate is a datetime (record_sent_email) or a "YYYY-MM-DD" string (older code)
    job_q = {"userId": to_oid(user_id), "normalized_company": key,
             "$or": [{"lastOutreachDate": {"$gte": cutoff}},
                     {"lastOutreachDate": {"$gte": cutoff.strftime("%Y-%m-%d")}}]}
    return bool(db["jobs"].count_documents(job_q))


PAUSED_REASON = "Automation is paused (no auto-send until you resume)"


def email_is_verified(item):
    """True only for an address the mail server accepted (emailVerified, and no label other than "verified")."""
    label = item.get("emailLabel")
    return bool(item.get("emailVerified")) and (not label or label == "verified")


def is_ai_draft(item):
    return ((item or {}).get("draft") or {}).get("source") in AI_SOURCES


def ai_reviewed_count(user_id, db=None):
    """AI-written emails (draft.source ai/repaired) this user has sent: they reviewed or approved each one."""
    db = db if db is not None else get_db()
    if db is None:
        return 0
    return db[QUEUE].count_documents({"userId": to_oid(user_id), "status": "sent",
                                      "draft.source": {"$in": list(AI_SOURCES)}})


def ai_review_reason(reviewed):
    return f"AI-written email: review needed ({reviewed}/{AI_REVIEW_FIRST} reviewed)"


def auto_send_decision(item, settings, now_local=None, sent_today=0, recently_contacted=False, manual_run=False,
                       ai_reviewed=None):
    """
    Returns (auto_send, reason). The docs/automation.md rule: auto-send enabled AND score >= minScore AND a
    verified email (always; requireVerified no longer turns this off) AND automation not paused AND automation
    enabled (not needed inside a run the user started, manual_run: such runs go ahead while automation is off,
    like the worker's manual runs) AND inside active hours AND under the daily cap AND no email to the company
    in the last 30 days AND, for an AI-written draft, at least AI_REVIEW_FIRST AI emails already sent by the user
    (`ai_reviewed`, see ai_reviewed_count; None skips the check, outreach.check_send_allowed repeats it at send
    time). `reason` names the first check that failed.
    """
    auto = (settings or {}).get("autoSend") or {}
    if not item.get("contactEmail"):
        return False, "No recruiter email found"
    if not auto.get("enabled", True):
        return False, "Auto-send is turned off"
    try:
        min_score = float(auto.get("minScore", 85))
    except (TypeError, ValueError):
        min_score = 85.0
    try:
        score = float(item.get("score") or 0)
    except (TypeError, ValueError):
        score = 0.0
    if score < min_score:
        return False, f"Score {score:g} is below the auto-send threshold {min_score:g}"
    if not email_is_verified(item):  # only `verified` is ever auto-sent, whatever requireVerified says
        label = item.get("emailLabel")
        return False, (f"Recruiter email is '{label}' (not verified)" if label else "Recruiter email is not verified")
    if (settings or {}).get("paused"):
        return False, PAUSED_REASON
    if not (settings or {}).get("enabled") and not manual_run:
        return False, "Automation is turned off (no auto-send)"
    if not in_active_hours(settings, now_local):
        return False, "Outside active hours"
    cap = int((settings or {}).get("dailyEmailCap", DEFAULTS["dailyEmailCap"]))
    if sent_today >= cap:
        return False, f"Daily email cap reached ({sent_today}/{cap})"
    if recently_contacted:
        return False, f"Already emailed this company in the last {DEDUPE_DAYS} days"
    if ai_reviewed is not None and is_ai_draft(item) and ai_reviewed < AI_REVIEW_FIRST:
        return False, ai_review_reason(ai_reviewed)
    return True, ""
