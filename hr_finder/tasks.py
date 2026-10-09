"""Background tasks (pass 3): verify an address once, or search the web for a recruiter. Stored in hr_finder_tasks."""
import os
import subprocess
import sys
import threading
import time
import traceback
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import timedelta

from . import contacts as C
from . import apollo, llm, result as R, search, store, verify
from .extract import extract_post_contact, is_free_mail

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEDUPE_HOURS = 24
PASS3_LLM_TIMEOUT = 8.0
MAX_CANDIDATES = 4
STUCK_MINUTES = 30  # a task still queued/running this long after its last update is dead (its process is gone)
_force = ContextVar("hr_finder_force_new_task", default=False)

_lock = threading.Lock()
_recent = {}  # dedupeKey -> (monotonic ts, task id)


def _db(db=None):
    if db is not None:
        return db
    import mongo_client
    return mongo_client.get_db()


def clear_recent():
    with _lock:
        _recent.clear()


@contextmanager
def force_new():
    """Inside this block queue() ignores the 24 h dedupe and always starts a fresh task ("search again")."""
    token = _force.set(True)
    try:
        yield
    finally:
        _force.reset(token)


def job_snapshot(job):
    return {"Title": job.get("Title") or job.get("title") or "", "Company": job.get("Company") or job.get("company") or "",
            "Location": job.get("Location") or job.get("location") or "",
            "ReferenceURL": job.get("ReferenceURL") or "",
            "Description": (job.get("Description") or job.get("description") or "")[:6000]}


# --- launching ----------------------------------------------------------------------------------------

def _launch_thread(task_id, db=None):
    threading.Thread(target=run_task, args=(task_id,), kwargs={"db": db}, name=f"hr-finder-{task_id}", daemon=True).start()


def _launch_process(task_id):
    """Detached `python -m hr_finder.cli task --id <id>` that outlives the caller (same flags as mcp_server/scrape_tools)."""
    kwargs = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
    else:
        kwargs["start_new_session"] = True
    subprocess.Popen([sys.executable, "-m", "hr_finder.cli", "task", "--id", str(task_id)], cwd=ROOT_DIR,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL, close_fds=True,
                     env=dict(os.environ, PYTHONIOENCODING="utf-8"), **kwargs)


def queue(db, uid, job, company, norm, what, payload, mode="process", force=False):
    """
    Create the task unless one exists for (user, company, email-or-"search") in the last 24 h, then start it.
    A task stuck queued/running past STUCK_MINUTES is never reused; force (or force_new()) starts a new task
    even when a live one exists. -> {"state", "taskId", "what"}. One round trip for a new task.
    """
    key = f"{uid}|{norm or (company or '').lower()}|{payload.get('email') or 'search'}"
    now = C.utcnow()
    force = force or _force.get()
    # Retire what must not be reused: dead tasks (stuck), and every task of this key when forced. Their dedupeKey
    # changes so the lookups below no longer find them; the documents stay for the queue items that point at them.
    retire = {"dedupeKey": key}
    if not force:
        retire.update(state={"$in": ["queued", "running"]}, updatedAt={"$lt": now - timedelta(minutes=STUCK_MINUTES)})
    if force or db[store.TASKS].find_one(retire, {"_id": 1}):  # a read first: the common path writes nothing extra
        db[store.TASKS].update_many(retire, {"$set": {"dedupeKey": f"{key}|retired"}})
        with _lock:
            _recent.pop(key, None)
    with _lock:
        hit = _recent.get(key)
        known_id = hit[1] if hit and time.monotonic() - hit[0] < DEDUPE_HOURS * 3600 else None
        if known_id is None:
            doc = {"userId": uid, "jobRef": job.get("ReferenceURL") or "", "company": company,
                   "normalizedCompany": norm, "state": "queued", "what": list(what), "payload": payload,
                   "result": None, "error": None, "createdAt": now, "updatedAt": now}
            res = db[store.TASKS].update_one(
                {"dedupeKey": key, "createdAt": {"$gte": now - timedelta(hours=DEDUPE_HOURS)}},
                {"$setOnInsert": doc}, upsert=True)
            created = res.upserted_id
            if created is not None:
                _recent[key] = (time.monotonic(), created)
    if known_id is None and created is not None:
        try:
            if mode == "thread":
                _launch_thread(created, db)
            else:
                _launch_process(created)
        except Exception as e:  # noqa: BLE001
            _finish(db, created, "failed", error=f"could not start the background task: {e}")
            return {"state": "failed", "taskId": str(created), "what": list(what)}
        return {"state": "queued", "taskId": str(created), "what": list(what)}
    flt = {"_id": known_id} if known_id is not None else {"dedupeKey": key, "createdAt": {"$gte": now - timedelta(hours=DEDUPE_HOURS)}}
    existing = db[store.TASKS].find_one(flt, {"state": 1, "what": 1})
    if not existing:
        return {"state": "none", "taskId": None, "what": list(what)}
    with _lock:
        _recent[key] = (time.monotonic(), existing["_id"])
    return {"state": existing.get("state") or "queued", "taskId": str(existing["_id"]), "what": existing.get("what") or list(what)}


def get_task(task_id, db=None):
    """-> {state, what, result, error, updatedAt} (state "none" when the task does not exist). Never raises."""
    try:
        doc = _db(db)[store.TASKS].find_one({"_id": store.to_oid(task_id)})
    except Exception as e:  # noqa: BLE001
        return {"state": "none", "what": [], "result": None, "error": str(e), "updatedAt": None}
    if not doc:
        return {"state": "none", "what": [], "result": None, "error": "task not found", "updatedAt": None}
    return {"state": doc.get("state"), "what": doc.get("what") or [], "result": doc.get("result"),
            "error": doc.get("error"), "updatedAt": doc.get("updatedAt")}


def _finish(db, task_id, state, result=None, error=None):
    db[store.TASKS].update_one({"_id": task_id}, {"$set": {"state": state, "result": result, "error": error,
                                                          "updatedAt": C.utcnow()}})


def run_task(task_id, db=None):
    """Run a queued task to completion. Every exception ends up in the task document. Never raises."""
    task_id = store.to_oid(task_id)
    try:
        db = _db(db)
        task = db[store.TASKS].find_one_and_update({"_id": task_id, "state": "queued"},
                                                   {"$set": {"state": "running", "updatedAt": C.utcnow()}})
        if not task:
            return get_task(task_id, db)  # unknown, or already running / finished elsewhere
    except Exception as e:  # noqa: BLE001
        return {"state": "failed", "what": [], "result": None, "error": str(e), "updatedAt": None}
    try:
        res = _run_search(db, task) if "search" in (task.get("what") or []) else _run_verify(db, task)
        res["background"] = {"state": "done", "taskId": str(task_id), "what": task.get("what") or []}
        R.finalize(res)
        _finish(db, task_id, "done", result=res)
        store.save_job_result(db, task.get("userId"), task.get("jobRef"), res)
    except Exception:  # noqa: BLE001
        try:
            _finish(db, task_id, "failed", error=traceback.format_exc()[-2000:])
        except Exception:  # noqa: BLE001
            pass
    return get_task(task_id, db)


# --- task bodies --------------------------------------------------------------------------------------

def _base_result(task, domain=None, source=None):
    res = R.blank()
    res["company"] = {"name": task.get("company"), "normalized": task.get("normalizedCompany"),
                      "domain": domain, "domainSource": source}
    return res


def _verification_fields(best):
    return {"emailLabel": best["label"], "verificationStatus": best["verificationStatus"],
            "verifiedAt": best["verifiedAt"], "isCatchAll": best["isCatchAll"], "smtpStatus": best["smtpStatus"],
            "mxHost": best["mxHost"], "verifiedEmail": best["email"],
            "emailConfidence": {"verified": 95, "likely": 60, "unverifiable": 50, "invalid": 0}.get(best["label"], 40),
            "updated_at": C.utcnow()}


def _save_check(db, doc, fields, evidence, rejected=(), guesses=()):
    """
    Write a check of fields["verifiedEmail"] onto a stored contact (doc is updated in place). -> contact id.
    proEmail becomes the checked address only when the contact has no address, has no proEmail and the address was
    built from a pattern (`guesses` = the built candidates), or its proEmail was rejected (now or earlier); a job-post /
    hand-entered proEmail the server did not reject is kept. When the check rejected a pattern guess stored as
    proEmail, proEmail is cleared. Every rejected address goes to rejectedEmails, including one the verification
    fields described until now, so moving those fields to another address never revives it.
    """
    fields = {k: v for k, v in fields.items() if k != "proEmail"}
    email, label = fields["verifiedEmail"], fields["emailLabel"]
    primary = (doc.get("proEmail") or "").strip().lower()
    previous = (doc.get("verifiedEmail") or doc.get("proEmail") or "").strip().lower()
    bad = [e for e in list(rejected) + [email] if e and (e != email or label == "invalid")]
    bad += [e for e in (primary, previous) if e and e != email and C.label_for(doc, e) == "invalid"]
    bad = list(dict.fromkeys(bad))
    if label == "invalid" and previous and previous != email and previous not in bad:
        fields = {"updated_at": fields["updated_at"]}  # a rejection never overwrites the verdict on a usable address
    elif label != "invalid" and (not C.primary_email(doc) or (guesses and not primary) or primary in bad):
        fields["proEmail"] = email
    if label == "invalid" and primary in guesses:
        fields["proEmail"] = ""
    update = {"$set": fields, "$addToSet": {"emailEvidence": {"$each": list(evidence)}}}
    if bad:
        update["$addToSet"]["rejectedEmails"] = {"$each": bad}
    db[store.CONTACTS].update_one({"_id": doc["_id"]}, update)
    doc.update(fields)
    doc["rejectedEmails"] = list(dict.fromkeys(list(doc.get("rejectedEmails") or []) + bad))
    return doc["_id"]


def _evidence_line(best):
    if best.get("provider") == "verifalia" and best.get("classification"):
        line = f"Verifalia check {best['verifiedAt'][:10]}: {best['label']} ({best['classification']}, {best['status']})"
        return f"{line}; {best['evidence']}" if best.get("evidence") else line
    line = f"SMTP check {best['verifiedAt'][:10]}: {best['label']} ({best['smtpStatus'][:80]})"
    return f"{line}; {best['evidence']}" if best.get("evidence") else line


def _apply_pattern_support(best, patterns, first, last, evidence):
    """unverifiable + a pattern with >= 2 known addresses at the domain -> likely (with the evidence line)."""
    label, why = verify.pattern_support(best, patterns, first, last)
    if label:
        best["label"] = label
        evidence.append(why)
    return best


UNVERIFIABLE_REASON = "the mail server accepts everything or would not answer; address not confirmed"


def _label_reason(best):
    if best.get("provider") == "verifalia" and best.get("classification") and best["label"] in ("verified", "invalid"):
        return ("Verifalia confirmed the mailbox exists" if best["label"] == "verified"
                else f"Verifalia says this address does not work ({best['status']})")
    if best["label"] == "unverifiable" and best.get("evidence"):
        return f"{best['evidence']}; address not confirmed"
    return {"verified": "the mail server accepted this address", "unverifiable": UNVERIFIABLE_REASON,
            "likely": "not confirmed by the mail server, but it follows the company's known email pattern",
            "invalid": "the mail server rejected this address"}[best["label"]]


def _save_domain(db, norm, domain, source, best, contacts, cd_doc, first=None, last=None, extra=None):
    if not norm or not domain or is_free_mail(domain):
        return
    patterns = C.merge_patterns((cd_doc or {}).get("patterns") if (cd_doc or {}).get("domain") == domain else [],
                                C.learn_patterns(contacts, domain))
    if best and best["label"] == "verified" and C.email_domain(best["email"]) == domain:
        p = C.derive_pattern(first, last, best["email"])
        if p:
            row = next((x for x in patterns if x["pattern"] == p), None)
            if row is None:
                row = {"pattern": p, "count": 0, "verifiedCount": 0}
                patterns.append(row)
            row["count"] += 1
            row["verifiedCount"] += 1
            patterns = C.sort_patterns(patterns)
    fields = {"domain": domain, "domainSource": source or "contact"}
    if best and C.email_domain(best["email"]) == domain:
        fields["mxOk"] = bool(best.get("mxHost"))
        fields["isCatchAll"] = bool(best.get("isCatchAll"))
    else:
        fields["mxOk"] = True
    fields.update({k: v for k, v in (extra or {}).items() if v is not None})
    store.save_company_domain(db, norm, fields, patterns)


def _run_verify(db, task):
    p = task.get("payload") or {}
    uid, norm = task.get("userId"), task.get("normalizedCompany")
    email = (p.get("email") or "").lower()
    cid = store.to_oid(p.get("contactId")) if p.get("contactId") else None
    doc = db[store.CONTACTS].find_one({"_id": cid}) if cid is not None else None
    built = bool(p.get("built"))
    first, last = p.get("firstName") or (doc or {}).get("firstName"), p.get("lastName") or (doc or {}).get("lastName")
    domain = C.email_domain(email)
    res = _base_result(task, p.get("domain") or (None if is_free_mail(domain) else domain), p.get("domainSource"))
    res["pass"] = "background"
    R.add_source(res, "smtp")

    if doc is not None and (C.label_for(doc, email) == "verified" or C.checked_recently(doc, email)):
        label = C.label_for(doc, email)
        res.update(found=label != "invalid", emailLabel=label, contact=R.contact_view(doc, email),
                   reason="address was already checked in the last 30 days; not verified again",
                   evidence=list(doc.get("emailEvidence") or []))
        return res

    emails = [email]
    contacts, cd_doc = store.company_snapshot(db, uid, norm)
    if built and first and not is_free_mail(domain):
        patterns = C.merge_patterns((cd_doc or {}).get("patterns"), C.learn_patterns(contacts, domain))
        rejected = set((doc or {}).get("rejectedEmails") or [])
        emails += [e for e in C.candidate_emails(first, last, domain, patterns, MAX_CANDIDATES + 2)
                   if e != email and e not in rejected]
        emails = emails[:MAX_CANDIDATES]
    best, attempts = verify.verify_candidates(emails, db=db)
    rejected_now = [a["email"] for a in attempts if a["label"] == "invalid"]
    line = _evidence_line(best)
    evidence = list(p.get("evidence") or []) + [line]
    if built:
        _apply_pattern_support(best, C.merge_patterns((cd_doc or {}).get("patterns"), C.learn_patterns(contacts, domain)),
                               first, last, evidence)
    guesses = emails if built else []

    if best["label"] == "invalid" and built:
        # every pattern address was rejected: remember them; a rejected guess stored as proEmail is cleared, so the
        # contact is kept without an address and is never offered as `likely` again
        if doc is not None:
            _save_check(db, doc, _verification_fields(best), [line], rejected=emails, guesses=guesses)
        res.update(found=False, emailLabel="invalid", reason="every address built from the pattern was rejected by the mail server",
                   evidence=evidence, contact=R.contact_view(doc, None) if doc is not None else R.person_view(p, None))
    else:
        fields = _verification_fields(best)
        if not is_free_mail(C.email_domain(best["email"])):
            fields["companyDomain"] = C.email_domain(best["email"])
        if doc is None and best["label"] != "invalid":
            doc = store.find_by_email(db, best["email"])  # the shared pool may hold it already: record the check there
        if doc is not None:
            _save_check(db, doc, fields, [line], rejected=rejected_now, guesses=guesses)
        elif best["label"] != "invalid":
            doc = store.new_contact_doc(uid, task.get("company"), norm, first, last, best["email"], best["label"],
                                        p.get("contactSource") or "job_post", evidence, title=p.get("title") or "",
                                        linkedin_url=p.get("linkedinUrl") or "")
            doc.update({k: v for k, v in fields.items() if k != "updated_at"})
            store.insert_contact(db, doc, dedupe=False)
        res.update(found=best["label"] != "invalid", emailLabel=best["label"], evidence=evidence,
                   contact=R.contact_view(doc, best["email"]) if doc is not None else R.person_view(p, best["email"]),
                   reason=_label_reason(best))
    if p.get("domain") and p.get("domain") == C.email_domain(best["email"]):
        _save_domain(db, norm, p["domain"], p.get("domainSource"), best, contacts, cd_doc, first, last)
    store.invalidate_company(None, norm)
    return res


def _stored_person(d):
    return {"firstName": d.get("firstName"), "lastName": d.get("lastName"),
            "name": f"{d.get('firstName')} {d.get('lastName')}", "title": C.contact_title(d),
            "job_title": C.contact_title(d), "location": d.get("location") or "",
            "linkedinUrl": d.get("linkedinUrl") or "", "contactId": d["_id"],
            "rejectedEmails": d.get("rejectedEmails") or []}


def _contact_id(person, contacts):
    cid = store.to_oid(person.get("contactId")) if person.get("contactId") else None
    if cid is None and person.get("linkedinUrl"):
        hit = next((d for d in contacts if (d.get("linkedinUrl") or "").rstrip("/") == person["linkedinUrl"].rstrip("/")), None)
        cid = hit["_id"] if hit else None
    if cid is None and person.get("firstName") and person.get("lastName"):
        hit = next((d for d in contacts if C.same_person(d, person["firstName"], person["lastName"])), None)
        cid = hit["_id"] if hit else None
    return cid


def _store_person(db, task, person, contacts, fields, evidence, source, domain):
    """Write the found address to the person's contact (existing or new). -> contact id."""
    cid = _contact_id(person, contacts)
    if cid is not None:
        db[store.CONTACTS].update_one({"_id": cid}, {"$set": fields, "$addToSet": {"emailEvidence": {"$each": evidence}}})
        return cid
    hit = store.find_by_email(db, fields["proEmail"])
    if hit is not None:  # the shared pool already holds the address (another user's / an unowned contact)
        return _save_check(db, hit, fields, evidence)
    doc = store.new_contact_doc(task.get("userId"), task.get("company"), task.get("normalizedCompany"),
                                person.get("firstName"), person.get("lastName"), fields["proEmail"], fields["emailLabel"],
                                source, evidence, title=person.get("title") or "",
                                linkedin_url=person.get("linkedinUrl") or "", location=person.get("location") or "",
                                domain=domain, website=domain)
    doc.update({k: v for k, v in fields.items() if k != "updated_at"})
    return store.insert_contact(db, doc, dedupe=False)


def run_search_now(db, job, user_id=None, person=None, reason=None, persist=False, allow_paid=False):
    """
    Pass 3 inline (no task document, no detached process), writing only to `db`. Benchmarks pass an in-memory
    database. With persist=False Apollo is not called at all unless allow_paid=True.
    """
    import mongo_client
    company = str(job.get("Company") or job.get("company") or "").strip()
    task = {"_id": None, "userId": store.to_oid(user_id), "company": company,
            "normalizedCompany": mongo_client.normalize_company_name(company),
            "payload": {"job": job_snapshot(job), "person": person, "reason": reason, "allowPaid": bool(allow_paid)}}
    return R.finalize(_run_search(db, task, apollo_persist=persist))


def _run_search(db, task, apollo_persist=True):
    p = task.get("payload") or {}
    uid, norm, company = task.get("userId"), task.get("normalizedCompany"), task.get("company")
    job = p.get("job") or {}
    allow_paid = bool(p.get("allowPaid"))
    contacts, cd_doc = store.company_snapshot(db, uid, norm)
    post = extract_post_contact(job)
    budget = search.Budget()
    info = {}
    domain, source = search.resolve_domain(company, norm, contacts, cd_doc, post, db, True, info=info, budget=budget,
                                           context=(job.get("Location"), job.get("Title")), allow_paid=allow_paid,
                                           apollo_persist=apollo_persist)
    res = _base_result(task, domain, source)
    res["pass"] = "background"
    R.add_source(res, *info.get("sources", []))
    if not domain:
        res["reason"] = "could not confirm the company's email domain (no MX-backed domain found)"
        res["evidence"] = list(info.get("evidence") or [])
        return res
    patterns = C.merge_patterns((cd_doc or {}).get("patterns") if (cd_doc or {}).get("domain") == domain else [],
                                C.learn_patterns(contacts, domain))
    evidence = [f"company domain {domain} from {source}"] + list(info.get("evidence") or [])
    res["evidence"] = evidence
    city = C.job_city(job)
    extra = {"apolloOrgId": info.get("orgId"), "employees": info.get("employees")}
    employees = info.get("employees")
    small = isinstance(employees, (int, float)) and employees <= apollo.SMALL_COMPANY
    has_verified = any(C.label_for(d, e) == "verified" for d in contacts for e in C.doc_emails(d))

    target = p.get("person") if (p.get("person") or {}).get("firstName") and (p.get("person") or {}).get("lastName") else None
    person, reason = None, None
    if target:
        person = target
        evidence.append("person chosen earlier from the job post / contacts")
        reason = p.get("reason") or "person named for this job"

    # ---- Apollo: a named target is matched by name + domain, otherwise search -> rank -> ONE reveal ----
    ap = apollo.find_contact(db, company, domain, info.get("orgId"), city, target, has_verified, small,
                             persist=apollo_persist, allow_paid=allow_paid)
    if ap["tried"]:
        R.add_source(res, "apollo")
    evidence += ap["evidence"]
    rejected = set((person or {}).get("rejectedEmails") or [])
    if ap["email"] and ap["email"] not in rejected:
        who = dict(ap["person"] or {})
        if target:  # keep the stored contact / post details of the named person
            who = dict(target, **{k: v for k, v in who.items() if v})
        email, label = ap["email"], ap["label"]
        now = C.utcnow().isoformat()
        best = {"email": email, "label": label, "verificationStatus": "deliverable" if label == "verified" else "unknown",
                "isCatchAll": False, "smtpStatus": evidence[-1], "mxHost": "", "verifiedAt": now, "evidence": None}
        if label != "verified" and not is_free_mail(C.email_domain(email)):
            R.add_source(res, "smtp")  # one probe of that single address: may confirm or reject Apollo's guess
            check, _ = verify.verify_candidates([email], db=db)
            if check["label"] in ("verified", "invalid"):
                best = check
                evidence.append(_evidence_line(check))
            elif check.get("evidence"):
                evidence.append(f"SMTP check: {check['evidence']}; Apollo's label kept")
        if best["label"] != "invalid":
            fields = _verification_fields(best)
            fields.update({"proEmail": email, "companyDomain": C.email_domain(email) if not is_free_mail(C.email_domain(email)) else domain})
            _save_domain(db, norm, domain, source, best if best["label"] == "verified" else None, contacts, cd_doc,
                         who.get("firstName"), who.get("lastName"), extra=extra)
            cid = _store_person(db, task, who, contacts, fields, evidence, "apollo", domain)
            store.invalidate_company(None, norm)
            res.update(found=True, emailLabel=best["label"], evidence=evidence,
                       reason=reason or f"{(who.get('title') or 'recruiter')[:60]} at {company} found via Apollo",
                       contact=R.person_view(dict(who, contactId=cid), email))
            return res
        rejected.add(email)
        evidence.append("Apollo's address was rejected by the mail server; trying the company's email pattern")
    if not person and ap["person"] and ap["person"].get("lastName") and not ap["person"].get("lastNameHidden"):
        person, reason = ap["person"], "best recruiting/HR title at the company (Apollo); no email available there"

    # ---- public profiles + stored contacts; only people with recruiting / HR evidence are eligible ----
    runner_up = None
    if not person:
        R.add_source(res, "web_search")
        people, ev = search.find_people(company, city, db, True, budget=budget)
        evidence += ev
        found_profiles = len(people)
        people += [_stored_person(d) for d, _, _, _ in C.rank_contacts(contacts, city, with_email=False)[:6]
                   if (d.get("lastName") or "").strip()]
        if not isinstance(employees, (int, float)):
            small = 0 < len(people) <= 5
        eligible = [x for x in people if C.role_evidence(x.get("title"), small)]
        eligible.sort(key=lambda x: C.contact_score(x, city), reverse=True)
        if not eligible:
            _save_domain(db, norm, domain, source, None, contacts, cd_doc, extra=extra)
            res["reason"] = ("no public recruiter profile found for this company" if not people else
                             f"{len(people)} profile(s) found, none with a recruiting / HR title; nobody was guessed")
            if people:
                evidence.append(f"{found_profiles} public profile(s) had no recruiter / HR / talent / people-ops title")
            return res
        top = patterns[0]["pattern"] if patterns else None
        choice = llm.pick_person(job, eligible, top, domain, timeout=PASS3_LLM_TIMEOUT) if len(eligible) > 1 else None
        if choice and choice.get("index") is not None:
            R.add_source(res, "ai")
            person, reason = eligible[choice["index"]], choice.get("reason") or "chosen by AI from public profiles"
        else:
            person = eligible[0]
            kind = C.role_evidence(person.get("title"), small)
            reason = ("recruiting / HR title on a public profile" if kind == "recruiter" else
                      "small company: founder / engineering lead on a public profile (no recruiter found)")
        runner_up = next((x for x in eligible if x is not person and C.role_evidence(x.get("title")) == "recruiter"), None)

    first, last = person.get("firstName"), person.get("lastName")
    rejected |= set(person.get("rejectedEmails") or [])
    emails = [e for e in C.candidate_emails(first, last, domain, patterns, MAX_CANDIDATES + len(rejected))
              if e not in rejected][:MAX_CANDIDATES]
    R.add_source(res, "smtp")
    best, attempts = verify.verify_candidates(emails, db=db)
    if best["label"] == "invalid" and runner_up is not None and attempts:
        # the server is honest (it rejected every address of the first person): one more recruiter is worth trying
        cid = _contact_id(person, contacts)
        if cid is not None:
            db[store.CONTACTS].update_one({"_id": cid}, {"$addToSet": {"rejectedEmails": {"$each": emails}},
                                                         "$set": {"updated_at": C.utcnow()}})
        evidence.append(f"every pattern address for {first} {last} was rejected; trying the next recruiter profile")
        person, reason = runner_up, "recruiting / HR title on a public profile (second choice; the first had no working address)"
        first, last = person.get("firstName"), person.get("lastName")
        skip = rejected | set(person.get("rejectedEmails") or [])
        emails = [e for e in C.candidate_emails(first, last, domain, patterns, MAX_CANDIDATES + len(skip))
                  if e not in skip][:MAX_CANDIDATES]
        best, attempts = verify.verify_candidates(emails, db=db)
    evidence.append(f"address built from {'the known pattern ' + patterns[0]['pattern'] if patterns else 'common patterns'}")
    evidence.append(_evidence_line(best))
    _apply_pattern_support(best, patterns, first, last, evidence)
    _save_domain(db, norm, domain, source, best, contacts, cd_doc, first, last, extra=extra)
    cid = _contact_id(person, contacts)

    if best["label"] == "invalid":
        if cid is not None:
            db[store.CONTACTS].update_one({"_id": cid}, {"$addToSet": {"rejectedEmails": {"$each": emails}},
                                                         "$set": {"updated_at": C.utcnow()}})
        res["contact"] = R.person_view(dict(person, contactId=cid), None)
        res["emailLabel"] = "invalid"
        res["reason"] = f"{reason}; but every candidate address was rejected by the mail server"
        return res

    fields = _verification_fields(best)
    fields.update({"proEmail": best["email"], "companyDomain": domain})
    cid = _store_person(db, task, dict(person, contactId=cid), contacts, fields, evidence, "web_search", domain)
    store.invalidate_company(None, norm)
    res.update(found=True, emailLabel=best["label"], reason=reason,
               contact=R.person_view(dict(person, contactId=cid), best["email"]))
    return res
