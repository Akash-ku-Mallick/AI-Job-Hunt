"""MongoDB access for the HR finder: the single pass-1 read, module caches, lazy indexes, contact writes."""
import threading
import time

from bson import ObjectId

from . import contacts as C

CONTACTS = "hr_contacts"
DOMAINS = "company_domains"
TASKS = "hr_finder_tasks"
SEARCH_CACHE = "hr_finder_search_cache"
USAGE = "hr_finder_usage"

CACHE_TTL = 600.0
MAX_COMPANY_CONTACTS = 300

PROJECTION = {k: 1 for k in (
    "firstName", "lastName", "occupation", "job_title", "location", "linkedinEmail", "proEmail", "email",
    "phoneNumbers", "proPhone", "phone", "linkedinUrl", "company_name", "company_website", "normalized_company",
    "emailConfidence", "verificationStatus", "isCatchAll", "emails", "smtpStatus", "verifiedAt", "rejectedEmails",
    "verifiedEmail", "emailLabel", "emailEvidence", "contactSource", "companyDomain", "userId")}

_lock = threading.Lock()
_company_cache = {}   # (uid, normalized) -> (ts, [contact docs], company_domains doc or None)
_own_cache = {}       # uid -> (ts, {own emails})
_indexed = set()      # id(db) for which indexes were requested


def to_oid(value):
    if isinstance(value, ObjectId) or value is None:
        return value
    try:
        return ObjectId(str(value))
    except Exception:  # noqa: BLE001
        return value


def clear_caches():
    with _lock:
        _company_cache.clear()
        _own_cache.clear()
        _indexed.clear()


def cached_company(uid, norm):
    with _lock:
        hit = _company_cache.get((str(uid), norm))
        if hit and time.monotonic() - hit[0] < CACHE_TTL:
            return list(hit[1]), hit[2]
    return None


def cache_company(uid, norm, docs, cd_doc):
    if norm:
        with _lock:
            _company_cache[(str(uid), norm)] = (time.monotonic(), list(docs), cd_doc)


def invalidate_company(uid, norm):
    with _lock:
        for key in [k for k in _company_cache if k[1] == norm and (uid is None or k[0] == str(uid))]:
            _company_cache.pop(key, None)


def cache_add_contact(uid, norm, doc):
    with _lock:
        hit = _company_cache.get((str(uid), norm))
        if hit:
            hit[1].append(doc)


def cached_own_emails(uid):
    with _lock:
        hit = _own_cache.get(str(uid))
        if hit and time.monotonic() - hit[0] < CACHE_TTL:
            return hit[1]
    return None


def fetch(db, uid, norm, emails=(), urls=(), domain=None, need_user=False):
    """
    ONE round trip: contacts of the company plus any contact holding one of the post's emails / profile
    links, the company_domains row, and (first time per user) the user's own addresses.
    -> (company_contacts, other_matches, company_domains_doc, own_emails or None)
    """
    ors = []
    if norm:
        ors.append({"normalized_company": norm})
    emails = [e for e in emails if e]
    if emails:
        ors += [{"proEmail": {"$in": emails}}, {"linkedinEmail": {"$in": emails}}, {"emails.email": {"$in": emails}}]
    urls = [u for u in urls if u]
    if urls:
        ors.append({"linkedinUrl": {"$in": urls + [u + "/" for u in urls]}})
    if domain:
        ors.append({"companyDomain": domain})
    if not ors and not (need_user and uid):
        return [], [], None, None
    match = {"$or": ors} if ors else {"_id": None}
    if uid is not None and ors:
        match = {"userId": uid, "$or": ors}
    pipeline = [{"$match": match}, {"$limit": MAX_COMPANY_CONTACTS}, {"$project": PROJECTION}]
    if norm:
        pipeline.append({"$unionWith": {"coll": DOMAINS, "pipeline": [
            {"$match": {"normalized_company": norm}}, {"$limit": 1},
            {"$addFields": {"_kind": {"$literal": "domain"}}}]}})
    if need_user and uid is not None:
        pipeline.append({"$unionWith": {"coll": "users", "pipeline": [
            {"$match": {"_id": uid}}, {"$limit": 1}, {"$project": {"email": 1, "emailConfig.email": 1}},
            {"$addFields": {"_kind": {"$literal": "user"}}}]}})
    company, others, cd_doc, own = [], [], None, None
    for doc in db[CONTACTS].aggregate(pipeline):
        kind = doc.get("_kind")
        if kind == "domain":
            cd_doc = doc
        elif kind == "user":
            own = {e.strip().lower() for e in (doc.get("email"), (doc.get("emailConfig") or {}).get("email"))
                   if isinstance(e, str) and e.strip()}
        elif norm and doc.get("normalized_company") == norm:
            company.append(doc)
        else:
            others.append(doc)
    if need_user and uid is not None:
        own = own or set()
        with _lock:
            _own_cache[str(uid)] = (time.monotonic(), own)
    return company, others, cd_doc, own


def ensure_indexes(db, wait=False):
    """Create the finder's indexes once per process. Runs off-thread unless wait=True; never raises."""
    with _lock:
        if id(db) in _indexed:
            return
        _indexed.add(id(db))

    def work():
        for coll, keys, kw in (
            (CONTACTS, [("normalized_company", 1)], {}),
            (CONTACTS, [("companyDomain", 1)], {}),
            (DOMAINS, [("normalized_company", 1)], {"unique": True}),
            (TASKS, [("userId", 1), ("createdAt", -1)], {}),
            (TASKS, [("dedupeKey", 1), ("createdAt", -1)], {}),
            (SEARCH_CACHE, [("query", 1)], {}),
        ):
            try:
                db[coll].create_index(keys, **kw)
            except Exception:  # noqa: BLE001
                pass

    if wait:
        work()
    else:
        threading.Thread(target=work, name="hr-finder-indexes", daemon=True).start()


def new_contact_doc(uid, company_name, norm, first, last, email, label, source, evidence, title="", phone="",
                    linkedin_url="", location="", domain=None, website=""):
    """A contact in the standard hr_contacts format plus the finder's fields."""
    now = C.utcnow()
    doc = {
        "firstName": first or "HR", "lastName": last if first else "Recruiter",
        "occupation": "", "job_title": title or "",
        "location": location or "", "linkedinEmail": "", "proEmail": email or "",
        "phoneNumbers": phone or "", "linkedinUrl": linkedin_url or "",
        "company_name": company_name or "", "company_website": website or "", "normalized_company": norm or "",
        "emailConfidence": {"verified": 95, "likely": 55, "untested": 40, "unverifiable": 40}.get(label, 0),
        "verificationStatus": "unknown", "isCatchAll": False, "emailSent": "No",
        "status": "HR_SCANNED", "tags": ["HR_SCANNED", {"job_post": "EXTRACTED_FROM_JD", "apollo": "APOLLO"}.get(source, "WEB_SEARCH")],
        "emailLabel": label, "emailEvidence": list(evidence or []), "contactSource": source,
        "verifiedAt": None, "companyDomain": domain or (C.email_domain(email) if email and not C.is_free_mail(C.email_domain(email)) else None),
        "created_at": now, "updated_at": now,
    }
    if uid is not None:
        doc["userId"] = uid
    return doc


def insert_contact(db, doc):
    res = db[CONTACTS].insert_one(doc)
    doc["_id"] = res.inserted_id
    cache_add_contact(doc.get("userId"), doc.get("normalized_company"), doc)
    return res.inserted_id


def company_snapshot(db, uid, norm):
    """Background-only read of a company's contacts and domain row (two round trips are fine there)."""
    if not norm:
        return [], None
    flt = {"normalized_company": norm}
    if uid is not None:
        flt["userId"] = uid
    docs = list(db[CONTACTS].find(flt, PROJECTION).limit(MAX_COMPANY_CONTACTS))
    return docs, db[DOMAINS].find_one({"normalized_company": norm})


def save_company_domain(db, norm, fields, patterns=None):
    if not norm:
        return
    update = dict(fields)
    update["updatedAt"] = C.utcnow()
    if patterns is not None:
        update["patterns"] = patterns
    db[DOMAINS].update_one({"normalized_company": norm}, {"$set": update}, upsert=True)
    invalidate_company(None, norm)
