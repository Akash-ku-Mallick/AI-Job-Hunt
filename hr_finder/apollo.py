"""
Apollo.io as a pass-3 source (docs/hr_finder.md, "Apollo"). Used before the web search.

  key        APPOLO_API_KEY or APOLLO_API_KEY (.env). Never logged; only the last 4 characters are ever shown.
  free       people search (mixed_people/api_search): no emails, no credits.
  paid       people/match (1 credit when an email is returned) and the organization lookup (1 credit).
             Both count against APOLLO_DAILY_CREDIT_CAP (default 10 per UTC day, hr_finder_usage).
  persist    persist=False -> no Apollo call at all unless allow_paid=True.

Every function returns None / an empty answer instead of raising. Tests replace `_http`.
"""
import os
import re
import sys
import threading
import time
from datetime import timedelta

from . import contacts as C
from . import store
from .extract import is_free_mail, is_not_company_domain

BASE = "https://api.apollo.io/api/v1"
TIMEOUT = 8
MIN_INTERVAL = 1.0          # seconds between two Apollo requests
BACKOFF_SECONDS = 15 * 60   # after HTTP 429
BLOCK_DAYS = 7              # a plan-restricted endpoint is not retried for this long
CACHE_DAYS = 30
DEFAULT_CAP = 10
PER_PAGE = 10

EP_PROFILE = "users/api_profile"
EP_PEOPLE = "mixed_people/api_search"
EP_PEOPLE_OLD = "mixed_people/search"
EP_MATCH = "people/match"
EP_ORG_ENRICH = "organizations/enrich"
EP_ORG_SEARCH = "mixed_companies/search"
ENDPOINTS = (EP_PROFILE, EP_PEOPLE, EP_PEOPLE_OLD, EP_MATCH, EP_ORG_ENRICH, EP_ORG_SEARCH)

HR_TITLES = ["recruiter", "talent acquisition", "human resources", "hr", "people operations", "hiring"]
LEADER_TITLES = ["founder", "co-founder", "cto", "head of engineering", "engineering manager"]
STATUS_LABEL = {"verified": "verified", "likely to engage": "likely", "likely_to_engage": "likely",
                "guessed": "likely", "extrapolated": "likely"}
SMALL_COMPANY = 50

_lock = threading.Lock()
_state = {"last_call": 0.0, "backoff_until": 0.0, "disabled": None}
_mem_blocked = {}   # endpoint -> reason (process memory; the database copy survives restarts)
_mem_ok = set()
_env_loaded = False


def reset_state():
    """Tests only."""
    with _lock:
        _state.update(last_call=0.0, backoff_until=0.0, disabled=None)
        _mem_blocked.clear()
        _mem_ok.clear()


# --- key ----------------------------------------------------------------------------------------------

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


def api_key():
    _load_env()
    for name in ("APPOLO_API_KEY", "APOLLO_API_KEY"):
        v = (os.environ.get(name) or "").strip().strip("'\"")
        if len(v) >= 10 and not v.lower().startswith("your_"):
            return v
    return ""


def mask(value):
    value = value or ""
    return ("..." + value[-4:]) if len(value) >= 8 else ("(set)" if value else "")


def _scrub(text):
    """Remove the key from any text before it is logged or stored."""
    key = api_key()
    text = str(text or "")
    return text.replace(key, mask(key)) if key else text


def _log(msg):
    print(f"[hr_finder] Apollo: {_scrub(msg)}", file=sys.stderr)


def daily_cap():
    try:
        return max(0, int(os.environ.get("APOLLO_DAILY_CREDIT_CAP") or DEFAULT_CAP))
    except ValueError:
        return DEFAULT_CAP


# --- HTTP ---------------------------------------------------------------------------------------------

def _http(method, path, params=None, body=None):
    """One request -> (status, json dict, headers). The only place that touches the network."""
    import requests
    resp = requests.request(method, f"{BASE}/{path}", params=params or None, json=body if body is not None else None,
                            timeout=(TIMEOUT, TIMEOUT),
                            headers={"x-api-key": api_key(), "Content-Type": "application/json",
                                     "Cache-Control": "no-cache", "accept": "application/json"})
    try:
        data = resp.json()
    except ValueError:
        data = {"error": (resp.text or "")[:200]}
    return resp.status_code, data if isinstance(data, dict) else {"data": data}, dict(resp.headers)


def _usage_coll(db):
    return db[store.USAGE] if db is not None else None


def _blocked_doc(db):
    try:
        return (_usage_coll(db).find_one({"_id": "apollo:endpoints"}) or {}) if db is not None else {}
    except Exception:  # noqa: BLE001
        return {}


def blocked_reason(db, endpoint):
    """Why an endpoint is skipped (plan restriction remembered for BLOCK_DAYS), or None."""
    if endpoint in _mem_blocked:
        return _mem_blocked[endpoint]
    row = (_blocked_doc(db).get("blocked") or {}).get(endpoint)
    if isinstance(row, dict) and row.get("at") and C.utcnow() - row["at"] < timedelta(days=BLOCK_DAYS):
        _mem_blocked[endpoint] = row.get("reason") or "not accessible on this plan"
        return _mem_blocked[endpoint]
    return None


def _remember(db, endpoint, blocked_reason_text=None, persist=True):
    if blocked_reason_text:
        _mem_blocked[endpoint] = blocked_reason_text
        _mem_ok.discard(endpoint)
    else:
        if endpoint in _mem_ok:
            return
        _mem_ok.add(endpoint)
    if db is None or not persist:
        return
    try:
        if blocked_reason_text:
            update = {"$set": {f"blocked.{endpoint}": {"at": C.utcnow(), "reason": blocked_reason_text[:160]}}}
        else:
            update = {"$set": {f"ok.{endpoint}": C.utcnow(), f"blocked.{endpoint}": None}}
        _usage_coll(db).update_one({"_id": "apollo:endpoints"}, update, upsert=True)
    except Exception:  # noqa: BLE001
        pass


def unavailable_reason(db=None):
    """None when Apollo may be called now."""
    if not api_key():
        return "no API key"
    if _state["disabled"]:
        return _state["disabled"]
    if time.monotonic() < _state["backoff_until"]:
        return "rate limited (backing off)"
    if db is not None:
        try:
            until = (_usage_coll(db).find_one({"_id": "apollo:state"}) or {}).get("unavailableUntil")
            if until and until > C.utcnow():
                _state["backoff_until"] = time.monotonic() + (until - C.utcnow()).total_seconds()
                return "rate limited (backing off)"
        except Exception:  # noqa: BLE001
            pass
    return None


def _call(db, endpoint, method="GET", params=None, body=None, persist=True):
    """-> json dict on HTTP 200, else None. Handles 401 / 403 / 422 / 429 without raising."""
    if unavailable_reason(db) or blocked_reason(db, endpoint):
        return None
    with _lock:
        wait = MIN_INTERVAL - (time.monotonic() - _state["last_call"])
        if wait > 0:
            time.sleep(wait)
        _state["last_call"] = time.monotonic()
    try:
        status, data, headers = _http(method, endpoint, params, body)
    except Exception as e:  # noqa: BLE001
        _log(f"{endpoint} request failed: {type(e).__name__}")
        return None
    message = _scrub(str(data.get("error") or data.get("message") or data.get("error_code") or ""))[:160]
    if status == 200:
        _remember(db, endpoint, None, persist)
        return data
    if status == 401:
        _state["disabled"] = "API key rejected (HTTP 401)"
        _log("the API key was rejected (HTTP 401); source disabled for this process")
    elif status == 403:
        _remember(db, endpoint, message or "not accessible on this plan", persist)
        _log(f"{endpoint} is not accessible with this key/plan (HTTP 403); remembered for {BLOCK_DAYS} days")
    elif status == 429:
        try:
            seconds = float((headers or {}).get("Retry-After") or (headers or {}).get("retry-after") or 0)
        except (TypeError, ValueError):
            seconds = 0
        seconds = min(max(seconds, BACKOFF_SECONDS), 6 * 3600)
        _state["backoff_until"] = time.monotonic() + seconds
        if db is not None and persist:
            try:
                _usage_coll(db).update_one({"_id": "apollo:state"}, {"$set": {
                    "unavailableUntil": C.utcnow() + timedelta(seconds=seconds)}}, upsert=True)
            except Exception:  # noqa: BLE001
                pass
        _log(f"rate limited (HTTP 429); source unavailable for {int(seconds // 60)} min")
    else:
        _log(f"{endpoint} answered HTTP {status} {message}")
    return None


# --- usage / credit cap -------------------------------------------------------------------------------

def _today_id():
    return "apollo:" + C.utcnow().strftime("%Y-%m-%d")


def usage_today(db):
    row = {}
    if db is not None:
        try:
            row = _usage_coll(db).find_one({"_id": _today_id()}) or {}
        except Exception:  # noqa: BLE001
            row = {}
    return {"reveals": int(row.get("reveals") or 0), "searches": int(row.get("searches") or 0),
            "orgLookups": int(row.get("orgLookups") or 0)}


def credits_left(db):
    u = usage_today(db)
    return daily_cap() - u["reveals"] - u["orgLookups"]


def _count(db, field):
    if db is None:
        return
    try:
        _usage_coll(db).update_one({"_id": _today_id()}, {"$inc": {field: 1}, "$set": {"updatedAt": C.utcnow()}}, upsert=True)
    except Exception:  # noqa: BLE001
        pass


def enabled(persist=True, allow_paid=False):
    """Read-only callers (persist=False) never reach Apollo unless they pass allow_paid=True."""
    return bool(api_key()) and (persist or allow_paid)


# --- cache --------------------------------------------------------------------------------------------

def _cache_get(db, key):
    if db is None:
        return None
    try:
        hit = db[store.SEARCH_CACHE].find_one({"query": key})
        if hit and hit.get("createdAt") and C.utcnow() - hit["createdAt"] < timedelta(days=CACHE_DAYS):
            return hit.get("results")
    except Exception:  # noqa: BLE001
        pass
    return None


def _cache_put(db, key, value, persist):
    if db is None or not persist:
        return
    try:
        db[store.SEARCH_CACHE].update_one({"query": key}, {"$set": {"results": value, "source": "apollo",
                                                                   "createdAt": C.utcnow()}}, upsert=True)
    except Exception:  # noqa: BLE001
        pass


# --- key check ----------------------------------------------------------------------------------------

_KEEP_RE = re.compile(r"plan|credit|limit|rate|usage|remaining|consumed|quota|is_master", re.I)
_DROP_RE = re.compile(r"key|token|secret|password|email|phone|^(?:first_|last_|full_|team_|user_)?name$|^id$|_id$", re.I)


def _sanitize(data, prefix="", out=None, depth=0):
    """Only plan / credit / rate-limit numbers survive; anything that looks like an identity or a secret is dropped."""
    out = {} if out is None else out
    if depth > 4 or len(out) >= 40:
        return out
    if isinstance(data, dict):
        for k, v in data.items():
            path = f"{prefix}.{k}" if prefix else str(k)
            if _DROP_RE.search(str(k)):
                continue
            if isinstance(v, (dict, list)):
                _sanitize(v, path, out, depth + 1)
            elif _KEEP_RE.search(path) and isinstance(v, (int, float, bool, str)) and len(str(v)) <= 60:
                out[path] = v
    elif isinstance(data, list):
        for i, v in enumerate(data[:5]):
            _sanitize(v, f"{prefix}[{i}]", out, depth + 1)
    return out


def check_key(db=None, persist=True):
    """
    GET users/api_profile -> sanitized summary (no key, no identity): whether the key works, plan / credit /
    rate-limit figures when Apollo returns them, which of our endpoints are known to work, today's usage.
    Never raises.
    """
    key = api_key()
    out = {"keyPresent": bool(key), "keyHint": mask(key) or None, "ok": False, "status": None, "profile": {},
           "rateLimits": {}, "endpoints": {}, "usageToday": usage_today(db), "dailyCreditCap": daily_cap(),
           "note": None}
    if not key:
        out["note"] = "set APPOLO_API_KEY (or APOLLO_API_KEY) in .env; the Apollo source is skipped until then"
        return out
    status = None
    try:
        with _lock:
            wait = MIN_INTERVAL - (time.monotonic() - _state["last_call"])
            if wait > 0:
                time.sleep(wait)
            _state["last_call"] = time.monotonic()
        status, data, headers = _http("GET", EP_PROFILE, {"include_credit_usage": "true"})
        out["rateLimits"] = {k.lower().replace("x-rate-limit-", ""): v for k, v in (headers or {}).items()
                             if k.lower().startswith("x-rate-limit-")}
    except Exception as e:  # noqa: BLE001
        out["note"] = f"request failed: {type(e).__name__}"
        data = {}
    out["status"] = status
    if status == 200:
        out["ok"] = True
        out["profile"] = _sanitize(data)
        _remember(db, EP_PROFILE, None, persist)
    elif status == 401:
        out["note"] = "the API key was rejected (HTTP 401)"
    elif status == 403:
        msg = _scrub(str(data.get("error") or data.get("message") or ""))[:160]
        _remember(db, EP_PROFILE, msg or "not accessible on this plan", persist)
        out["ok"] = True  # the key is valid; this endpoint just is not part of the plan / key scope
        out["note"] = f"key accepted, but {EP_PROFILE} is not accessible with this key/plan: {msg}"[:240]
    elif status == 429:
        out["note"] = "rate limited (HTTP 429)"
    elif status is not None:
        out["note"] = f"HTTP {status}: " + _scrub(str(data.get("error") or data.get("message") or ""))[:160]
    doc = _blocked_doc(db)
    for ep in ENDPOINTS:
        why = blocked_reason(db, ep)
        if why:
            out["endpoints"][ep] = f"blocked: {why}"[:120]
        elif ep in _mem_ok or (doc.get("ok") or {}).get(ep):
            out["endpoints"][ep] = "ok"
        else:
            out["endpoints"][ep] = "not called yet"
    return out


# --- company ------------------------------------------------------------------------------------------

def _org_view(org):
    if not isinstance(org, dict):
        return None
    domain = C.host_of(org.get("primary_domain") or org.get("website_url") or "")
    if not domain or is_free_mail(domain) or is_not_company_domain(domain):
        domain = None
    return {"orgId": org.get("id"), "name": org.get("name"), "domain": domain,
            "employees": org.get("estimated_num_employees")}


def resolve_company(db, company, domain=None, persist=True, allow_paid=False):
    """
    Organization by domain (organizations/enrich) or by name (mixed_companies/search).
    -> {orgId, name, domain, employees} or None. Costs one credit, so it obeys the daily cap and is cached 30 days.
    """
    if not enabled(persist, allow_paid) or not (company or domain):
        return None
    key = f"apollo:org:{(domain or '').lower()}|{(company or '').strip().lower()}"
    hit = _cache_get(db, key)
    if hit is not None:
        return hit or None
    if credits_left(db) <= 0:
        return None
    org = None
    if domain:
        data = _call(db, EP_ORG_ENRICH, "GET", {"domain": domain}, persist=persist)
        if data is not None:
            _count(db, "orgLookups")
            org = _org_view(data.get("organization"))
    elif company:
        data = _call(db, EP_ORG_SEARCH, "POST", {"q_organization_name": company, "per_page": 5, "page": 1}, persist=persist)
        if data is not None:
            _count(db, "orgLookups")
            from .domains import core_tokens
            want = core_tokens(company)
            for row in (data.get("organizations") or []) + (data.get("accounts") or []):
                view = _org_view(row)
                name = re.sub(r'[^a-z0-9]+', ' ', str((view or {}).get("name") or "").lower())
                if view and view["domain"] and want and all(t in name.split() or t in name.replace(" ", "") for t in want):
                    org = view
                    break
    if org is not None or domain or company:
        _cache_put(db, key, org or {}, persist)
    return org


# --- people -------------------------------------------------------------------------------------------

def _person_view(p):
    org = p.get("organization") or {}
    last = p.get("last_name") or ""
    return {"apolloId": p.get("id"), "firstName": (p.get("first_name") or "").strip(), "lastName": last.strip(),
            "lastNameHidden": not last and bool(p.get("last_name_obfuscated")),
            "title": (p.get("title") or "").strip()[:120], "job_title": (p.get("title") or "").strip()[:120],
            "location": ", ".join(x for x in (p.get("city"), p.get("country")) if x),
            "linkedinUrl": p.get("linkedin_url") or "", "hasEmail": p.get("has_email"),
            "organization": org.get("name") or ""}


def search_people(db, domain, org_id=None, city="", titles=None, persist=True, allow_paid=False):
    """Recruiters at one organization. No emails, no credits. -> list of people (cached 30 days) or None when unavailable."""
    if not enabled(persist, allow_paid) or not (domain or org_id):
        return None
    titles = list(titles or HR_TITLES)
    key = f"apollo:people:{org_id or domain}:{','.join(titles)}:{(city or '').lower()}"
    hit = _cache_get(db, key)
    if hit is not None:
        return hit
    params = {"person_titles[]": titles, "per_page": PER_PAGE, "page": 1, "include_similar_titles": "true"}
    if org_id:
        params["organization_ids[]"] = [org_id]
    if domain:
        params["q_organization_domains_list[]"] = [domain]
    if city:
        params["person_locations[]"] = [city]
    data = None
    for ep in (EP_PEOPLE, EP_PEOPLE_OLD):
        if blocked_reason(db, ep):
            continue
        data = _call(db, ep, "POST", params, persist=persist)
        if data is not None:
            _count(db, "searches")
            break
        if not blocked_reason(db, ep):
            break  # failed for a reason other than the plan: the older endpoint would fail the same way
    if data is None:
        return None
    people = [_person_view(p) for p in (data.get("people") or []) + (data.get("contacts") or []) if isinstance(p, dict)]
    people = [p for p in people if p["firstName"]]
    _cache_put(db, key, people, persist)
    return people


def rank_people(people, city="", small=False):
    """Recruiter / HR / talent / people-ops first; founders and engineering leads only for a small company."""
    rows = []
    for p in people or []:
        role = C.role_evidence(p.get("title"), small)
        if role:
            rows.append((C.contact_score(p, city) + (5 if p.get("hasEmail") in (True, "true", "Yes") else 0), p))
    rows.sort(key=lambda r: r[0], reverse=True)
    return [p for _, p in rows]


def label_for_status(status):
    return STATUS_LABEL.get(str(status or "").strip().lower())


def reveal(db, person=None, domain=None, company=None, persist=True, allow_paid=False):
    """
    people/match for ONE person (Apollo id, or name + domain). reveal_personal_emails is always false.
    -> {email, label, status, firstName, lastName, title, linkedinUrl} (email None when Apollo has none), or
    None when the call was not made (no key, cap reached, endpoint blocked, rate limited).
    """
    person = person or {}
    if not enabled(persist, allow_paid):
        return None
    ident = person.get("apolloId") or f"{person.get('firstName', '')} {person.get('lastName', '')}".strip().lower()
    if not ident or not (person.get("apolloId") or domain or company):
        return None
    key = f"apollo:match:{ident}:{domain or company or ''}".lower()
    hit = _cache_get(db, key)
    if hit is not None:
        return hit
    if credits_left(db) <= 0:
        return None
    params = {"reveal_personal_emails": "false", "reveal_phone_number": "false"}
    if person.get("apolloId"):
        params["id"] = person["apolloId"]
    else:
        params.update(first_name=person.get("firstName") or "", last_name=person.get("lastName") or "")
        if domain:
            params["domain"] = domain
        if company:
            params["organization_name"] = company
    data = _call(db, EP_MATCH, "POST", params, persist=persist)
    if data is None:
        return None
    _count(db, "reveals")
    m = data.get("person") or {}
    if not person.get("apolloId") and m and C.name_token(m.get("first_name")) != C.name_token(person.get("firstName")):
        m = {}  # matched by name: somebody else came back, so this is not our person
    email = (m.get("email") or "").strip().lower()
    label = label_for_status(m.get("email_status"))
    if not email or "@" not in email or email.startswith("email_not_unlocked") or not label or \
            is_not_company_domain(C.email_domain(email)):
        email, label = None, None
    out = {"email": email, "label": label, "status": m.get("email_status"),
           "firstName": (m.get("first_name") or person.get("firstName") or "").strip(),
           "lastName": (m.get("last_name") or person.get("lastName") or "").strip(),
           "title": (m.get("title") or person.get("title") or "").strip()[:120],
           "linkedinUrl": m.get("linkedin_url") or person.get("linkedinUrl") or "",
           "apolloId": m.get("id") or person.get("apolloId"), "matched": bool(m)}
    _cache_put(db, key, out, persist)
    return out


def find_contact(db, company, domain, org_id=None, city="", target=None, has_verified=False, small=False,
                 persist=True, allow_paid=False):
    """
    The Apollo step of pass 3: (a named target) or (search -> rank -> the single best person) -> one reveal.
    -> {"tried": bool, "person": {...}|None, "email", "label", "evidence": [...], "people": n, "skipped": why|None}
    """
    out = {"tried": False, "person": None, "email": None, "label": None, "evidence": [], "people": 0, "skipped": None}
    if not enabled(persist, allow_paid):
        out["skipped"] = "no API key" if not api_key() else "read-only call"
        return out
    why = unavailable_reason(db)
    if why:
        out["skipped"] = why
        return out
    if not domain and not org_id:
        out["skipped"] = "company domain unknown"
        return out
    out["tried"] = True
    person = None
    if target and target.get("firstName") and target.get("lastName"):
        person = {"firstName": target["firstName"], "lastName": target["lastName"], "title": target.get("title") or "",
                  "linkedinUrl": target.get("linkedinUrl") or ""}
    else:
        people = search_people(db, domain, org_id, city, persist=persist, allow_paid=allow_paid)
        if people is not None and not people and city:
            people = search_people(db, domain, org_id, "", persist=persist, allow_paid=allow_paid)
        if people is None:
            out["skipped"] = blocked_reason(db, EP_PEOPLE) and "people search is not part of this Apollo plan" or \
                unavailable_reason(db) or "people search failed"
            out["evidence"].append(f"Apollo: {out['skipped']}")
            return out
        out["people"] = len(people)
        ranked = rank_people(people, city, small)
        if not ranked:
            out["evidence"].append(f"Apollo: {len(people)} profile(s) at {domain}, none with a recruiting/HR title")
            return out
        person = ranked[0]
        out["evidence"].append(f"Apollo people search at {domain}: {len(people)} profile(s); best title match "
                               f"'{person.get('title') or 'unknown'}'")
    out["person"] = person
    if has_verified:
        out["skipped"] = "a verified contact is already stored for this company; no credit spent"
        return out
    if credits_left(db) <= 0 and _cache_get(db, f"apollo:match:{person.get('apolloId') or ''}:{domain or company or ''}".lower()) is None:
        out["skipped"] = f"daily Apollo credit cap reached ({daily_cap()})"
        out["evidence"].append("Apollo: daily credit cap reached, email not revealed")
        return out
    got = reveal(db, person, domain, company, persist=persist, allow_paid=allow_paid)
    if got is None:
        out["skipped"] = blocked_reason(db, EP_MATCH) and "people/match is not part of this Apollo plan" or \
            unavailable_reason(db) or "reveal not possible"
        return out
    if got.get("firstName"):
        person = dict(person, firstName=got["firstName"], lastName=got.get("lastName") or person.get("lastName") or "",
                      title=got.get("title") or person.get("title") or "", job_title=got.get("title") or person.get("title") or "",
                      linkedinUrl=got.get("linkedinUrl") or person.get("linkedinUrl") or "", lastNameHidden=False)
        out["person"] = person
    if got.get("email"):
        out["email"], out["label"] = got["email"], got["label"]
        out["evidence"].append(f"Apollo: {got.get('status')}")
    else:
        out["evidence"].append(f"Apollo: no email available ({got.get('status') or 'no match'})")
    return out
