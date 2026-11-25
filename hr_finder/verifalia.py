"""
Verifalia (https://verifalia.com/developers) as a second opinion on email deliverability.

Our own SMTP probe (verify.py) runs from this machine's IP, which Microsoft 365, Mimecast, Proofpoint and others
often refuse, so many addresses stay `unverifiable` / `untested`. Verifalia checks from its own servers.

  credentials  VERIFALIA_USERNAME + VERIFALIA_PASSWORD (.env): a dedicated Verifalia user with only the
               email-validations permission (client area -> Users). A browser app key works as a username
               with no password. Never logged.
  budget       the free plan gives 25 credits a day; a Standard-quality check costs 1. VERIFALIA_DAILY_CAP
               (default 25) caps our own use per UTC day (hr_finder_usage, "verifalia:<day>"); an HTTP 402
               (out of credits) pauses Verifalia until the next UTC day.
  cache        every answer is kept 30 days per address (email_checks), shared by all users: an address is
               never paid for twice.

check() never raises: it returns a result dict (same shape as verify._result) or None with a reason.
Tests replace `_http`.
"""
import base64
import os
import sys
import time
from datetime import timedelta

from . import contacts as C
from . import store

BASES = ("https://api-1.verifalia.com/v2.7", "https://api-2.verifalia.com/v2.7", "https://api-3.verifalia.com/v2.7")
TIMEOUT = 40              # the submit call long-polls up to WAIT_MS
WAIT_MS = 30000
MAX_WAIT_S = 75           # give up on one check after this long
DEFAULT_CAP = 25
CACHE_DAYS = 30
QUALITY = "Standard"      # 1 credit; High = 2, Extreme = 4
CHECKS = "email_checks"

# Verifalia classification / status -> our label (docs: "Validation status codes")
RISKY_INVALID = {"DomainIsWellKnownDea", "MailboxIsDea", "MailExchangerIsHoneypot", "MailExchangerIsParked",
                 "MailExchangerIsWellKnownDea"}   # disposable / honeypot / parked: never worth emailing
CATCH_ALL = {"ServerIsCatchAll"}

_env_loaded = False
_state = {"paused_day": None}


def reset_state():
    """Tests only."""
    _state["paused_day"] = None


def _load_env():
    global _env_loaded
    if _env_loaded:
        return
    _env_loaded = True
    try:
        from dotenv import load_dotenv
        load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))
    except Exception:  # noqa: BLE001
        pass


def credentials():
    """(username, password) or None. A browser app key is a username without a password."""
    _load_env()
    user = (os.environ.get("VERIFALIA_USERNAME") or os.environ.get("VERIFALIA_BROWSER_APP_KEY") or "").strip().strip("'\"")
    pwd = (os.environ.get("VERIFALIA_PASSWORD") or "").strip().strip("'\"")
    if not user or user.lower().startswith("your"):
        return None
    return user, pwd


def configured():
    return credentials() is not None


def daily_cap():
    try:
        return max(0, int(os.environ.get("VERIFALIA_DAILY_CAP") or DEFAULT_CAP))
    except ValueError:
        return DEFAULT_CAP


def _log(msg):
    creds = credentials()
    text = str(msg)
    if creds:
        for secret in creds:
            if secret:
                text = text.replace(secret, "***")
    print(f"[hr_finder] Verifalia: {text}", file=sys.stderr)


# --- HTTP ---------------------------------------------------------------------------------------------

def _http(method, url, body=None):
    """One request -> (status, json dict, headers). The only place that touches the network."""
    import requests
    user, pwd = credentials() or ("", "")
    token = base64.b64encode(f"{user}:{pwd}".encode()).decode()
    resp = requests.request(method, url, json=body, timeout=(10, TIMEOUT),
                            headers={"Authorization": f"Basic {token}", "Accept": "application/json",
                                     "Accept-Encoding": "gzip"})
    try:
        data = resp.json() if resp.content else {}
    except ValueError:
        data = {"error": (resp.text or "")[:200]}
    return resp.status_code, data if isinstance(data, dict) else {"data": data}, dict(resp.headers)


def _request(method, path_or_url, body=None):
    """Tries the three API hosts in turn on network / 5xx errors (as the official SDKs do)."""
    last = (0, {"error": "no endpoint reachable"}, {})
    for base in BASES:
        url = path_or_url if path_or_url.startswith("http") else f"{base}/{path_or_url.lstrip('/')}"
        try:
            status, data, headers = _http(method, url, body)
        except Exception as e:  # noqa: BLE001
            last = (0, {"error": f"{type(e).__name__}: {e}"[:200]}, {})
            continue
        if status >= 500:
            last = (status, data, headers)
            continue
        return status, data, headers
    return last


# --- budget / cache -----------------------------------------------------------------------------------

def _today():
    return C.utcnow().strftime("%Y-%m-%d")


def _usage_id():
    return "verifalia:" + _today()


def used_today(db):
    if db is None:
        return 0
    try:
        return int((db[store.USAGE].find_one({"_id": _usage_id()}) or {}).get("checks") or 0)
    except Exception:  # noqa: BLE001
        return 0


def _count(db):
    if db is not None:
        try:
            db[store.USAGE].update_one({"_id": _usage_id()}, {"$inc": {"checks": 1}, "$set": {"updatedAt": C.utcnow()}},
                                       upsert=True)
        except Exception:  # noqa: BLE001
            pass


def _paused(db):
    if _state["paused_day"] == _today():
        return True
    if db is not None:
        try:
            row = db[store.USAGE].find_one({"_id": _usage_id()}) or {}
            if row.get("outOfCredits"):
                _state["paused_day"] = _today()
                return True
        except Exception:  # noqa: BLE001
            pass
    return False


def _pause(db):
    _state["paused_day"] = _today()
    if db is not None:
        try:
            db[store.USAGE].update_one({"_id": _usage_id()}, {"$set": {"outOfCredits": True, "updatedAt": C.utcnow()}},
                                       upsert=True)
        except Exception:  # noqa: BLE001
            pass


def unavailable_reason(db=None):
    """Why a paid check can't run now, or None."""
    if not configured():
        return "Verifalia is not set up (VERIFALIA_USERNAME / VERIFALIA_PASSWORD in .env)"
    if _paused(db):
        return "Verifalia credits are used up for today"
    if used_today(db) >= daily_cap():
        return f"daily Verifalia limit reached ({daily_cap()})"
    return None


def cached(db, email):
    if db is None:
        return None
    try:
        doc = db[CHECKS].find_one({"_id": (email or "").strip().lower()})
    except Exception:  # noqa: BLE001
        return None
    if not doc or not doc.get("checkedAt") or doc["checkedAt"] < C.utcnow() - timedelta(days=CACHE_DAYS):
        return None
    return doc


# --- mapping ------------------------------------------------------------------------------------------

def label_for(classification, status):
    """Verifalia classification + status -> (label, verificationStatus, isCatchAll)."""
    if classification == "Deliverable":
        return "verified", "deliverable", False
    if classification == "Undeliverable":
        return "invalid", "undeliverable", False
    if classification == "Risky":
        if status in CATCH_ALL:
            return "unverifiable", "catch_all", True
        if status in RISKY_INVALID:
            return "invalid", "undeliverable", False
        return "unverifiable", "unknown", False
    return "unverifiable", "unknown", False  # Unknown: DNS / SMTP timeouts, temporary failures


def _flags(entry):
    names = (("isRoleAccount", "role account"), ("isFreeEmailAddress", "free email provider"),
             ("isDisposableEmailAddress", "disposable address"))
    return [text for key, text in names if entry.get(key)]


def to_result(email, entry, checked_at=None):
    """A Verifalia entry -> the result shape of verify._result (+ provider fields)."""
    classification, status = entry.get("classification") or "Unknown", entry.get("status") or "Unknown"
    label, vstatus, catch_all = label_for(classification, status)
    flags = _flags(entry)
    evidence = f"Verifalia: {classification} ({status})" + (f"; {', '.join(flags)}" if flags else "")
    if entry.get("suggestions"):
        evidence += f"; did you mean {', '.join(entry['suggestions'][:2])}?"
    return {"email": email, "label": label, "verificationStatus": vstatus, "isCatchAll": catch_all,
            "smtpStatus": f"Verifalia {classification} ({status})", "mxHost": "",
            "verifiedAt": (checked_at or C.utcnow()).isoformat(), "evidence": evidence, "probes": 0,
            "provider": "verifalia", "classification": classification, "status": status, "flags": flags}


# --- API calls ----------------------------------------------------------------------------------------

def _entry_from(data):
    entries = data.get("entries")
    if isinstance(entries, dict):
        entries = entries.get("data")
    return entries[0] if isinstance(entries, list) and entries else None


def _submit(email):
    """-> (entry dict | None, error text | None, status code)."""
    status, data, headers = _request("POST", f"email-validations?waitTime={WAIT_MS}",
                                     {"entries": [{"inputData": email}], "quality": QUALITY, "deduplication": "Off"})
    deadline = time.monotonic() + MAX_WAIT_S
    while status == 202:
        overview = data.get("overview") or {}
        job_id = overview.get("id")
        location = headers.get("Location") or headers.get("location")
        if not (job_id or location) or time.monotonic() > deadline:
            return None, "check did not finish in time", 202
        status, data, headers = _request("GET", location or f"email-validations/{job_id}?waitTime={WAIT_MS}")
    if status == 200:
        entry = _entry_from(data)
        return (entry, None, 200) if entry else (None, "empty answer", 200)
    reason = {401: "Verifalia login failed (check VERIFALIA_USERNAME / VERIFALIA_PASSWORD)",
              402: "Verifalia credits are used up", 403: "the Verifalia user lacks the email-validations permission",
              429: "Verifalia rate limit"}.get(status) or f"HTTP {status}: {str(data.get('title') or data.get('error') or '')[:120]}"
    return None, reason, status


def check(email, db=None, persist=True, force=False):
    """
    Deliverability of one address -> (result | None, reason | None). A cached answer (30 days) is free and
    returned first unless force=True. persist=False never spends a credit (read-only callers).
    """
    email = (email or "").strip().lower()
    if "@" not in email:
        return None, "not an email address"
    hit = None if force else cached(db, email)
    if hit:
        res = to_result(email, hit.get("entry") or {}, hit.get("checkedAt"))
        res["cached"] = True
        return res, None
    if not persist:
        return None, "read-only lookup: Verifalia not used"
    why = unavailable_reason(db)
    if why:
        return None, why
    _count(db)  # counted before the call: a crash mid-request still uses the credit
    entry, err, status = _submit(email)
    if err:
        if status == 402:
            _pause(db)
        _log(f"{email.split('@')[-1]}: {err}")
        return None, err
    entry = {k: entry.get(k) for k in ("classification", "status", "isRoleAccount", "isFreeEmailAddress",
                                       "isDisposableEmailAddress", "suggestions", "emailAddress") if k in entry}
    now = C.utcnow()
    if db is not None:
        try:
            db[CHECKS].update_one({"_id": email}, {"$set": {"entry": entry, "checkedAt": now, "provider": "verifalia",
                                                           "quality": QUALITY}}, upsert=True)
        except Exception:  # noqa: BLE001
            pass
    return to_result(email, entry, now), None


def balance():
    """{configured, ok, freeCredits, freeCreditsResetIn, creditPacks, note}. Costs nothing."""
    if not configured():
        return {"configured": False, "ok": False, "note": "set VERIFALIA_USERNAME and VERIFALIA_PASSWORD in .env"}
    status, data, _ = _request("GET", "credits/balance")
    if status != 200:
        return {"configured": True, "ok": False,
                "note": {401: "login failed", 403: "user lacks the credits:read permission (checks may still work)"}
                .get(status, f"HTTP {status}")}
    return {"configured": True, "ok": True, "freeCredits": data.get("freeCredits"),
            "freeCreditsResetIn": data.get("freeCreditsResetIn"), "creditPacks": data.get("creditPacks"), "note": None}


def status(db=None):
    """Budget overview for the dashboard / MCP (no API call)."""
    return {"configured": configured(), "usedToday": used_today(db), "dailyCap": daily_cap(),
            "available": unavailable_reason(db) is None, "reason": unavailable_reason(db)}
