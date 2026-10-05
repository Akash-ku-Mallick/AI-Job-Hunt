"""Recruiter contact lookup (delegated to hr_finder, see docs/hr_finder.md) and email verification."""
import logging
import re

log = logging.getLogger("automation")

EMAIL_RE = re.compile(r"^[\w.+-]+@[\w-]+(\.[\w-]+)+$")
GENERIC_BAD = ("noreply", "no-reply", "donotreply", "do-not-reply", "example.com")


def valid_email(email):
    email = (email or "").strip().lower()
    return bool(EMAIL_RE.match(email)) and not any(b in email for b in GENERIC_BAD)


def verify_email(email):
    """DNS MX + catch-all + SMTP check, as the MCP verify_email_contact tool does.
    Returns {"status": deliverable|undeliverable|catch_all|unknown|invalid_syntax, "deliverable": bool|None}."""
    email = (email or "").strip().lower()
    if not valid_email(email):
        return {"status": "invalid_syntax", "deliverable": False}
    try:
        import email_verifier
    except ImportError:
        return {"status": "unknown", "deliverable": None, "reason": "email_verifier unavailable"}
    domain = email.split("@", 1)[1]
    try:
        mx_hosts = email_verifier.get_mx_records(domain)
        if not mx_hosts:
            return {"status": "undeliverable", "deliverable": False, "reason": f"No MX records for {domain}"}
        mx = mx_hosts[0]
        catch_all = email_verifier.is_catch_all_domain(domain, mx)
        code, _message = email_verifier.smtp_tickle(email, mx)
        if code in (550, 551, 552, 553, 501):
            return {"status": "undeliverable", "deliverable": False}
        if code in (250, 251) and not catch_all:
            return {"status": "deliverable", "deliverable": True}
        if code in (250, 251):
            return {"status": "catch_all", "deliverable": None}
        return {"status": "unknown", "deliverable": None}
    except Exception as e:
        return {"status": "unknown", "deliverable": None, "reason": str(e)}


LABEL_WORDS = {"verified": "Verified", "likely": "Likely", "untested": "Not checked yet",
               "unverifiable": "Can't be verified", "invalid": "Invalid"}


def label_word(label):
    return LABEL_WORDS.get(label or "", "Not checked yet")


def _find_recruiter(job, user_id, persist, background):
    from hr_finder import find_recruiter
    return find_recruiter(job, user_id=user_id, persist=persist, background=background)


def _job_for_finder(company, parse_data, job):
    """The job dict handed to hr_finder. An email the JD parser extracted is appended to the description so
    the finder sees it as 'printed in the post' (label untested, never verified)."""
    j = dict(job or {})
    j.setdefault("Company", company)
    extracted = (parse_data or {}).get("extractedEmail")
    if valid_email(extracted) and extracted.strip().lower() not in (j.get("Description") or "").lower():
        j["Description"] = (f"{j.get('Description') or ''}\n" + f"Contact: {extracted.strip()}").strip()
    return j


def map_finder_result(res):
    """hr_finder result -> {email, name, title, verified, source, verification, emailLabel, reason, evidence,
    pass, taskId, taskState}. `verified` is True only for emailLabel == "verified"."""
    res = res or {}
    c = res.get("contact") or {}
    email = (c.get("email") or "").strip().lower() or None
    label = res.get("emailLabel")
    if label == "invalid":  # never offered
        email, label = None, None
    bg = res.get("background") or {}
    return {"email": email, "name": c.get("name") or None, "title": c.get("title") or None,
            "verified": bool(email) and label == "verified", "source": res.get("pass") or "hr_finder",
            "verification": {"status": label} if label else None,
            "emailLabel": label if email else None, "reason": res.get("reason"),
            "evidence": list(res.get("evidence") or []), "pass": res.get("pass"),
            "taskId": bg.get("taskId"), "taskState": bg.get("state")}


def lookup_hr_contacts(company, job=None, user_id=None, persist=False, background=None):
    """The recruiter hr_finder picks for the company, as a 0/1-element list of mapped contacts
    (read-only unless persist=True)."""
    mapped = map_finder_result(_find_recruiter(_job_for_finder(company, None, job), user_id, persist, background))
    return [mapped] if mapped["email"] or mapped["name"] else []


def find_contact(company, parse_data=None, job=None, db=None, verifier=None, user_id=None, dry_run=False,
                 background="thread"):
    """
    Picks the recruiter email for a job via hr_finder.find_recruiter (persist=False on a dry run).
    Returns the mapped dict (see map_finder_result) or None when there is neither an email nor a
    background search running. `verifier` is ignored (hr_finder does the SMTP check in its background
    pass); `db` is unused (hr_finder uses the shared connection).
    """
    res = _find_recruiter(_job_for_finder(company, parse_data, job), user_id, not dry_run, background)
    mapped = map_finder_result(res)
    if mapped["email"] or mapped["taskState"] in ("queued", "running"):
        return mapped
    return None
