"""MCP recruiter tools on top of hr_finder (docs/hr_finder.md). server.py registers the tools; the logic lives
here so it can be tested with a stubbed finder. The MCP server is long-lived and uses the default detached-process
background mode for pass 3 (hr_finder's "process")."""
import re
import time

MAX_WAIT = 45
LABELS = ("verified", "likely", "untested", "unverifiable", "invalid")


def _finder():
    import hr_finder
    return hr_finder


def build_job(company="", title="", text="", job_ref=""):
    """A job dict for hr_finder, or the ReferenceURL string when only a job_ref is given."""
    job_ref, company = (job_ref or "").strip(), (company or "").strip()
    if job_ref and not (company or title or text):
        return job_ref
    job = {"Company": company, "Title": (title or "").strip(), "Description": text or ""}
    if job_ref:
        job["ReferenceURL"] = job_ref
    return job


def find_recruiter(job_ref="", company="", title="", text="", wait_seconds=0, user_id=None,
                   finder=None, sleep=time.sleep, now=time.monotonic):
    """-> the hr_finder result dict (+ `waitedMs`). With wait_seconds (0-45) and a queued/running background
    task, polls get_task and returns the task's result when it finishes in time."""
    f = finder or _finder()
    if not (job_ref or company or title or text):
        return {"found": False, "reason": "Give job_ref or company (title / text help).", **_empty()}
    res = f.find_recruiter(build_job(company, title, text, job_ref), user_id=user_id)
    bg = res.get("background") or {}
    wait = max(0, min(int(wait_seconds or 0), MAX_WAIT))
    waited = 0.0
    if wait and bg.get("taskId") and bg.get("state") in ("queued", "running"):
        start = now()
        while now() - start < wait:
            task = f.get_task(bg["taskId"]) or {}
            if task.get("state") in ("done", "failed"):
                if task.get("state") == "done" and task.get("result"):
                    res = task["result"]
                else:
                    res = dict(res, background=dict(bg, state="failed", error=task.get("error")))
                break
            sleep(1.0)
        waited = now() - start
    res = dict(res)
    res["waitedMs"] = round(waited * 1000)
    res["nextStep"] = _next_step(res)
    return res


def _empty():
    return {"pass": None, "contact": {}, "emailLabel": None, "evidence": [], "timingsMs": {},
            "background": {"state": "none", "taskId": None, "what": []}}


def _next_step(res):
    bg = res.get("background") or {}
    if bg.get("state") in ("queued", "running") and bg.get("taskId"):
        return f"Search still running: call recruiter_search_status(task_id='{bg['taskId']}') in a few seconds."
    label = res.get("emailLabel")
    if res.get("found") and label and label != "verified":
        return f"Email is '{label}', not verified: it will not be auto-sent. Use verify_email_contact to check it."
    return None


def search_status(task_id, finder=None):
    f = finder or _finder()
    task = f.get_task((task_id or "").strip()) if task_id else None
    if task is None:
        return {"state": "none", "error": "task_id is required."}
    out = dict(task)
    out["taskId"] = task_id
    out["nextStep"] = _next_step(task["result"]) if task.get("result") else None
    return out


def apollo_status(db=None, apollo=None):
    """Apollo key / plan / credit / endpoint status (hr_finder.apollo.check_key). The key itself is never returned."""
    try:
        if apollo is None:
            from hr_finder import apollo
        return apollo.check_key(db)
    except Exception as e:
        return {"keyPresent": None, "ok": False, "note": f"check failed: {type(e).__name__}"}


def _norm(s):
    return re.sub(r"\s+", " ", (s or "").strip())


def other_contacts(company, exclude_email=None, db=None, limit=5):
    """Up to `limit` other ranked contacts at the company: name, title, email label (no addresses of unknown
    quality are invented)."""
    if db is None or not company:
        return []
    try:
        from hr_finder import contacts as C
        docs = list(db["hr_contacts"].find({"$or": [
            {"company_name": {"$regex": re.escape(company), "$options": "i"}},
            {"normalized_company": company.lower().strip()}]}).limit(200))
        rows = C.rank_contacts(docs, with_email=True)
    except Exception:
        return []
    out = []
    for doc, email, label, score in rows:
        if exclude_email and (email or "").lower() == exclude_email.lower():
            continue
        out.append({"name": _norm(" ".join(x for x in [doc.get("firstName"), doc.get("lastName")] if x)),
                    "title": _norm(doc.get("job_title")), "email": email, "emailLabel": label,
                    "score": score})
        if len(out) >= limit:
            break
    return out


def find_hr_contacts(company_name, job_title="", job_text="", job_ref="", include_phone=False, limit=25,
                     user_id=None, db=None, finder=None):
    """Routes through hr_finder: the finder result plus up to 5 other ranked contacts at the company."""
    if not (company_name or "").strip():
        return {"success": False, "error": "company_name is required."}
    res = find_recruiter(job_ref=job_ref, company=company_name, title=job_title, text=job_text,
                         user_id=user_id, finder=finder)
    c = res.get("contact") or {}
    if not include_phone:
        c = {k: v for k, v in c.items() if k != "phone"}
        res = dict(res, contact=c)
    others = other_contacts(company_name, c.get("email"), db, limit=min(5, max(0, int(limit or 5))))
    return {"success": True, "company": company_name, "finder": res, "other_contacts": others,
            "count": (1 if res.get("found") else 0) + len(others)}


def finder_label(verification):
    """Maps a verify_email_contact verification dict to the hr_finder label vocabulary."""
    status = (verification or {}).get("status")
    return {"deliverable": "verified", "catch_all": "unverifiable", "undeliverable": "invalid",
            "unknown": "unverifiable"}.get(status, "untested" if status != "invalid_syntax" else "invalid")
