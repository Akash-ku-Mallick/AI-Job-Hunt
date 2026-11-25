"""find_recruiter: one target recruiter and one email for a job. See docs/hr_finder.md."""
import os
import sys
from time import perf_counter

import mongo_client

from . import contacts as C
from . import llm, result as R, store, tasks
from .extract import clean_person_name, extract_post_contact, is_generic_mailbox, job_text, split_name


def _ms(t0):
    return round((perf_counter() - t0) * 1000, 1)


def find_recruiter(job, user_id=None, allow_ai=True, allow_background=True, persist=True, db=None, background=None,
                   allow_paid=False):
    """
    job: job dict (Title, Company, Description, ReferenceURL, ...) or a ReferenceURL string.
    background: "process" (default; detached `python -m hr_finder.cli task`) or "thread" (long-running worker).
    allow_paid: recorded in the pass-3 task so that Apollo credits may be spent (see tasks.run_search_now for
                read-only callers; with persist=True Apollo is used anyway, within the daily cap).
    Never raises: on any problem the result has found=False and a reason.
    """
    t0 = perf_counter()
    res = R.blank()
    try:
        _find(res, job, user_id, allow_ai, allow_background, persist, db,
              background or os.environ.get("HR_FINDER_BACKGROUND") or "process", allow_paid)
    except Exception as e:  # noqa: BLE001
        print(f"[hr_finder] find_recruiter failed: {e!r}", file=sys.stderr)
        keep = res
        res = R.blank(f"lookup failed: {type(e).__name__}: {e}"[:200])
        res["company"], res["timingsMs"] = keep["company"], keep["timingsMs"]
    try:
        R.finalize(res)
    except Exception as e:  # noqa: BLE001
        print(f"[hr_finder] finalize failed: {e!r}", file=sys.stderr)
    res["timingsMs"]["total"] = _ms(t0)
    return res


def _by_email(docs, email):
    return next((d for d in docs if email in C.doc_emails(d)), None)


def _by_url(docs, urls):
    want = {u.rstrip("/").lower() for u in urls}
    return next((d for d in docs if (d.get("linkedinUrl") or "").rstrip("/").lower() in want), None) if want else None


def _usable_email(doc):
    """First address of the contact that the mail server has not rejected -> (email, label)."""
    for e in C.doc_emails(doc):
        label = C.label_for(doc, e)
        if label != "invalid":
            return e, label
    return None, None


def _better_person(company_docs, city, mailbox_label):
    """A stored, named recruiter whose address is at least as trustworthy as the post's shared mailbox."""
    for doc, email, label, _ in C.rank_contacts(company_docs, city, with_email=True):
        if C.has_real_name(doc) and not is_generic_mailbox(email) and C.role_evidence(C.contact_title(doc)) and \
                C.LABEL_RANK.get(label, -1) >= C.LABEL_RANK.get(mailbox_label, -1) and \
                (label == "verified" or C.is_real_address(doc, email)):
            return doc, email, label
    return None


def _find(res, job, user_id, allow_ai, allow_background, persist, db, mode, allow_paid=False):
    if db is None:
        db = mongo_client.get_db()
    if db is None:
        res["reason"] = "database unavailable"
        return
    if isinstance(job, str):  # one extra read, outside the pass-1 budget (counted in total)
        ref = job
        job = db["jobs"].find_one({"ReferenceURL": ref, "userId": store.to_oid(user_id)} if user_id else {"ReferenceURL": ref})
        if not job and user_id:
            job = db["jobs"].find_one({"ReferenceURL": ref})
        if not job:
            res["reason"] = f"job not found: {ref}"[:200]
            return
    if not isinstance(job, dict):
        res["reason"] = "job must be a dict or a ReferenceURL string"
        return

    uid = store.to_oid(user_id if user_id is not None else job.get("userId"))
    company = str(job.get("Company") or job.get("company") or "").strip()
    norm = mongo_client.normalize_company_name(company)
    res["company"].update(name=company or None, normalized=norm or None)
    city = C.job_city(job)

    # ---------------- pass 1: job post + one database read ----------------
    t1 = perf_counter()
    R.add_source(res, "job_post", "database")
    own = store.cached_own_emails(uid) if uid is not None else set()
    need_user = uid is not None and own is None
    post = extract_post_contact(job, own or ())
    cached = store.cached_company(uid, norm) if norm and not need_user else None
    others = []
    if cached and ((post["email"] and not _by_email(cached[0], post["email"])) or
                   (post["linkedinUrls"] and not _by_url(cached[0], post["linkedinUrls"]))):
        cached = None  # the post names someone the cache has not seen: ask the database
    if cached:
        company_docs, cd_doc = cached
    else:
        company_docs, others, cd_doc, fetched_own = store.fetch(db, uid, norm, post["emails"][:5],
                                                               post["linkedinUrls"][:3], need_user=need_user)
        store.cache_company(uid, norm, company_docs, cd_doc)
        if fetched_own and set(post["emails"]) & fetched_own:
            post = extract_post_contact(job, fetched_own)  # drop the candidate's own address
    all_docs = company_docs + others

    domain, dsource, trusted = C.fast_domain(company, norm, company_docs, cd_doc, post)
    res["company"].update(domain=domain, domainSource=dsource)
    if cd_doc and cd_doc.get("externalMailBlocked"):
        res.setdefault("warnings", []).append(
            "Recipient organization blocks external cold email (5.7.1). Outreach via LinkedIn is recommended."
        )
    patterns = []
    if domain and trusted:
        patterns = C.merge_patterns((cd_doc or {}).get("patterns") if (cd_doc or {}).get("domain") == domain else [],
                                    C.learn_patterns(company_docs, domain))
    evidence = list(post["evidence"])
    job_ctx = {"db": db, "uid": uid, "job": job, "company": company, "norm": norm, "mode": mode,
               "persist": persist, "allow_background": allow_background, "domain": domain, "dsource": dsource}

    def verify_payload(email, doc=None, built=False, person=None):
        person = person or {}
        return {"email": email, "contactId": str(doc["_id"]) if doc is not None and doc.get("_id") is not None else None,
                "built": built, "firstName": person.get("firstName") or (doc or {}).get("firstName"),
                "lastName": person.get("lastName") or (doc or {}).get("lastName"),
                "title": person.get("title"), "linkedinUrl": person.get("linkedinUrl"),
                "domain": domain if domain and C.email_domain(email) == domain else None, "domainSource": dsource,
                "evidence": evidence[:6]}

    hint = None  # a person named by the post for whom no address is known yet
    done = False
    if post["email"]:
        existing = _by_email(all_docs, post["email"])
        if existing is None and persist:  # before inserting: the pool may hold it in another letter case / company name
            existing = store.find_by_email(db, post["email"])
        label = C.label_for(existing, post["email"]) if existing else "untested"
        mailbox = is_generic_mailbox(post["email"]) and not post["name"]
        better = _better_person(company_docs, city, label) if mailbox and label != "invalid" else None
        if better:
            # a real recruiter with an address at least as good beats the shared mailbox printed in the post
            doc, email, plabel = better
            evidence.append(f"the post only gives the shared mailbox {post['email']}; a named recruiter is stored for {company}")
            res.update(found=True, emailLabel=plabel, contact=R.contact_view(doc, email),
                       reason=f"{(C.contact_title(doc) or 'recruiter')[:60]} at {company} from your contacts "
                              f"(preferred over the shared mailbox in the post)" +
                              ("" if plabel == "verified" else f"; address is {plabel}"))
            res["pass"] = "database"
            res["timingsMs"]["pass1"] = _ms(t1)
            if existing is None and persist:
                store.insert_contact(db, store.new_contact_doc(
                    uid, company, norm, None, "", post["email"], "untested", "job_post", list(post["evidence"]),
                    phone=post["phone"] or "", location=str(job.get("Location") or ""),
                    domain=domain if domain and C.email_domain(post["email"]) == domain else None), dedupe=False)
            if plabel != "verified" and C.needs_verify(doc, email):
                res["background"] = _background(job_ctx, ["verify"], verify_payload(email, doc))
            done = True
        elif label == "invalid":
            evidence.append("the address in the job post was rejected by the mail server earlier; not used")
        elif existing:
            res.update(found=True, emailLabel=label, contact=R.contact_view(existing, post["email"]),
                       reason=("shared hiring mailbox printed in the job post (already in your contacts)" if mailbox
                               else "contact address given in the job post (already in your contacts)"))
            res["pass"] = "job_post"
            res["timingsMs"]["pass1"] = _ms(t1)
            if C.needs_verify(existing, post["email"]):
                res["background"] = _background(job_ctx, ["verify"], verify_payload(post["email"], existing))
            done = True
        else:
            doc = store.new_contact_doc(uid, company, norm, post["firstName"], post["lastName"] or "", post["email"],
                                        "untested", "job_post", evidence, title=post["title"] or "",
                                        phone=post["phone"] or "", linkedin_url=post["linkedinUrl"] or "",
                                        location=str(job.get("Location") or ""),
                                        domain=domain if domain and C.email_domain(post["email"]) == domain else None)
            if persist:
                store.insert_contact(db, doc, dedupe=False)  # the pool was searched for the address above
            res.update(found=True, emailLabel="untested", contact=R.contact_view(doc, post["email"]),
                       reason=("shared hiring mailbox printed in the job post; not checked with the mail server yet"
                               if mailbox else
                               "contact address given in the job post; not checked with the mail server yet"))
            res["contact"]["phone"] = res["contact"]["phone"] or post["phone"]
            res["pass"] = "job_post"
            res["timingsMs"]["pass1"] = _ms(t1)
            res["background"] = _background(job_ctx, ["verify"], verify_payload(post["email"], doc if persist else None, person=post))
            done = True
    elif post["linkedinUrl"] or post["name"]:
        existing = _by_url(all_docs, post["linkedinUrls"]) or next(
            (d for d in company_docs if post["lastName"] and C.same_person(d, post["firstName"], post["lastName"])), None)
        email, label = _usable_email(existing) if existing else (None, None)
        if email:
            evidence.append("person named in the job post matched a stored contact")
            res.update(found=True, emailLabel=label, contact=R.contact_view(existing, email),
                       reason="person named in the job post; address from your contacts")
            res["pass"] = "database"
            res["timingsMs"]["pass1"] = _ms(t1)
            if C.needs_verify(existing, email):
                res["background"] = _background(job_ctx, ["verify"], verify_payload(email, existing))
            done = True
        else:
            first = post["firstName"] or (existing or {}).get("firstName")
            last = post["lastName"] or (existing or {}).get("lastName")
            if first and (not existing or C.has_real_name(existing) or post["firstName"]):
                hint = {"firstName": first, "lastName": last or "", "title": post["title"] or (C.contact_title(existing) if existing else None),
                        "linkedinUrl": post["linkedinUrl"] or (existing or {}).get("linkedinUrl"), "phone": post["phone"],
                        "contactId": existing["_id"] if existing else None, "doc": existing,
                        "name": " ".join(x for x in (first, last) if x), "location": (existing or {}).get("location") or ""}
                built = _build(hint, patterns, domain)
                if built:  # named person + known company pattern: no AI needed
                    doc = existing
                    evidence.append(f"address built from the company pattern {built[1]}@{domain}")
                    if doc is None:
                        doc = store.new_contact_doc(uid, company, norm, first, last or "", built[0], "likely", "job_post",
                                                    evidence, title=hint["title"] or "", phone=post["phone"] or "",
                                                    linkedin_url=hint["linkedinUrl"] or "", domain=domain)
                        if persist:
                            store.insert_contact(db, doc)
                    res.update(found=True, emailLabel="likely", contact=R.contact_view(doc, built[0]),
                               reason="person named in the job post; address built from the company's email pattern")
                    res["pass"] = "job_post"
                    res["timingsMs"]["pass1"] = _ms(t1)
                    res["background"] = _background(job_ctx, ["verify"], verify_payload(
                        built[0], doc if doc.get("_id") is not None else None, built=True, person=hint))
                    done = True

    if not done:
        ranked = C.rank_contacts(company_docs, city, with_email=True)
        if ranked:
            doc, email, label, _ = ranked[0]
            title = C.contact_title(doc) or "contact"
            evidence.append(f"best of {len(ranked)} stored contact(s) with an address at {company}")
            res.update(found=True, emailLabel=label, contact=R.contact_view(doc, email),
                       reason=f"{title[:60]} at {company} from your contacts" +
                              ("" if label == "verified" else f"; address is {label}"))
            res["pass"] = "database"
            res["timingsMs"]["pass1"] = _ms(t1)
            if label != "verified" and C.needs_verify(doc, email):
                res["background"] = _background(job_ctx, ["verify"], verify_payload(email, doc))
            done = True
    res["evidence"] = evidence
    if done:
        if persist:
            store.ensure_indexes(db)
        return
    res["timingsMs"]["pass1"] = _ms(t1)

    # ---------------- pass 2: one small AI call ----------------
    people = ([hint] if hint else []) + [
        {"firstName": d.get("firstName"), "lastName": d.get("lastName") or "", "title": C.contact_title(d),
         "name": " ".join(x for x in (d.get("firstName"), d.get("lastName")) if x), "location": d.get("location") or "",
         "linkedinUrl": d.get("linkedinUrl"), "contactId": d["_id"], "doc": d}
        for d, _, _, _ in C.rank_contacts(company_docs, city, with_email=False)[:llm.MAX_PEOPLE]
        if not (hint and hint.get("contactId") == d["_id"])]
    person, reason = (hint, "person named in the job post") if hint else (None, None)
    text = job_text(job)
    # No stored people, no known pattern and nobody named in the post: an AI call cannot produce an address.
    if allow_ai and (people or (patterns and text.strip())):
        t2 = perf_counter()
        R.add_source(res, "ai")
        top = patterns[0]["pattern"] if patterns else None
        choice = llm.pick_person(job, people, top, domain if trusted else None)
        if choice and choice.get("index") is not None:
            person, reason = people[choice["index"]], choice.get("reason") or "chosen by AI from your contacts"
            evidence.append("person chosen by AI from the company's stored contacts")
        elif choice and choice.get("name") and choice["name"].lower() in text.lower() and clean_person_name(choice["name"]):
            first, last = split_name(clean_person_name(choice["name"]))
            person = {"firstName": first, "lastName": last, "title": choice.get("title"), "linkedinUrl": None,
                      "contactId": None, "doc": None}
            reason = choice.get("reason") or "contact person named in the job post"
            evidence.append("contact person read from the job post by AI")
        elif people and not person and C.role_evidence(people[0].get("title"), True):
            person, reason = people[0], "best title match among your contacts (keyword ranking; AI gave no answer)"
            evidence.append("AI unavailable; chosen by title keywords")
        res["timingsMs"]["pass2"] = _ms(t2)
        if person:
            built = _build(person, patterns, domain)
            if built:
                evidence.append(f"address built from the company pattern {built[1]}@{domain}")
                res.update(found=True, emailLabel="likely", reason=reason,
                           contact=R.person_view(person, built[0]) if not person.get("doc")
                           else R.contact_view(person["doc"], built[0]))
                res["pass"] = "ai"
                res["background"] = _background(job_ctx, ["verify"], verify_payload(built[0], person.get("doc"), built=True, person=person))
                if persist:
                    store.ensure_indexes(db)
                return

    # ---------------- nothing usable now: pass 3 has to search ----------------
    if person:
        res["contact"] = R.contact_view(person["doc"], None) if person.get("doc") else R.person_view(person, None)
        res["reason"] = f"{reason}; no confirmed email pattern for the company yet"
    elif not company:
        res["reason"] = "the job has no company name and the post names no contact"
    else:
        res["reason"] = "no contact in the job post and no stored contact with a usable address for this company"
    if company:
        payload = {"job": tasks.job_snapshot(job), "reason": reason, "allowPaid": bool(allow_paid),
                   "person": {k: (str(v) if k == "contactId" and v else v) for k, v in person.items() if k != "doc"} if person else None}
        if person and person.get("doc"):
            payload["person"]["rejectedEmails"] = person["doc"].get("rejectedEmails") or []
        res["background"] = _background(job_ctx, ["search"], payload)
    if persist:
        store.ensure_indexes(db)


def _build(person, patterns, domain):
    """-> (email, pattern) from the best known pattern, skipping addresses already rejected for this person."""
    if not domain or not patterns or not person.get("firstName"):
        return None
    rejected = set((person.get("doc") or {}).get("rejectedEmails") or [])
    if person.get("doc"):
        rejected |= {e for e in C.doc_emails(person["doc"]) if C.label_for(person["doc"], e) == "invalid"}
    for p in patterns:
        if p.get("status") == "invalidated":
            continue
        e = C.build_email(p["pattern"], person.get("firstName"), person.get("lastName"), domain)
        if e and e not in rejected:
            return e, p["pattern"]
    return None


def _background(ctx, what, payload):
    """Queue (or, when read-only, only describe) the background work."""
    if not ctx["allow_background"]:
        return {"state": "none", "taskId": None, "what": []}
    if not ctx["persist"]:
        return {"state": "none", "taskId": None, "what": list(what)}
    try:
        return tasks.queue(ctx["db"], ctx["uid"], ctx["job"], ctx["company"], ctx["norm"], what, payload, ctx["mode"])
    except Exception as e:  # noqa: BLE001
        print(f"[hr_finder] could not queue background task: {e!r}", file=sys.stderr)
        return {"state": "failed", "taskId": None, "what": list(what)}
