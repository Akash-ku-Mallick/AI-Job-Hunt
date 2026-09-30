"""Recruiter contact lookup and email verification (same sources as the MCP find_hr_contacts /
verify_email_contact tools: jd_parser output, the hr_contacts collection and email_verifier)."""
import logging
import re

from .db import get_db
from .settings import company_key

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


def lookup_hr_contacts(company, db=None, limit=25):
    """hr_contacts for the company (same match as the MCP find_hr_contacts tool)."""
    db = db if db is not None else get_db()
    if db is None or not company:
        return []
    norm = company_key(company)
    clauses = [{"company_name": {"$regex": re.escape(company), "$options": "i"}}]
    if norm:
        clauses += [{"normalized_company": norm},
                    {"normalized_company": {"$regex": re.escape(norm), "$options": "i"}}]
    try:
        return list(db["hr_contacts"].find({"$or": clauses}).limit(limit))
    except Exception as e:
        log.warning("hr_contacts lookup failed for %s: %s", company, e)
        return []


def _name(contact):
    return " ".join(x for x in [contact.get("firstName"), contact.get("lastName")] if x).strip() or None


def find_contact(company, parse_data=None, job=None, db=None, verifier=verify_email):
    """
    Picks the best recruiter email for a job. Returns
    {"email", "name", "verified", "source", "verification"} or None when nothing usable was found.

    Order: contacts already marked deliverable in hr_contacts, then an email published in the JD,
    then other hr_contacts with an email, then the job's ContactEmail. Contacts marked undeliverable
    are skipped. An unverified pick is checked with the SMTP verifier; `verified` is True only for a
    deliverable result, a stored "deliverable" status, or an address published in the JD itself.
    """
    parse_data = parse_data or {}
    contacts = list(parse_data.get("matchedContacts") or [])
    seen = {(c.get("proEmail") or "").lower() for c in contacts}
    for c in lookup_hr_contacts(company, db):
        if (c.get("proEmail") or "").lower() not in seen:
            contacts.append(c)

    candidates = []  # (rank, email, name, verified, source)
    for c in contacts:
        email = (c.get("proEmail") or "").strip().lower()
        status = (c.get("verificationStatus") or "").lower()
        if not valid_email(email) or status == "undeliverable":
            continue
        if status == "deliverable":
            candidates.append((0, email, _name(c), True, "hr_contacts"))
        else:
            candidates.append((2, email, _name(c), False, "hr_contacts"))
    jd_email = (parse_data.get("extractedEmail") or "").strip().lower()
    if valid_email(jd_email):
        candidates.append((1, jd_email, None, True, "job_description"))
    job_email = ((job or {}).get("ContactEmail") or "").strip().lower()
    if valid_email(job_email):
        candidates.append((3, job_email, None, False, "job"))
    if not candidates:
        return None

    candidates.sort(key=lambda c: c[0])
    fallback = None
    checks = 0
    for _rank, email, name, verified, source in candidates:
        if verified:
            return {"email": email, "name": name, "verified": True, "source": source, "verification": None}
        if verifier is None or checks >= 3:
            fallback = fallback or {"email": email, "name": name, "verified": False, "source": source,
                                    "verification": None}
            continue
        checks += 1
        verification = verifier(email)
        if verification.get("deliverable") is True:
            return {"email": email, "name": name, "verified": True, "source": source, "verification": verification}
        if verification.get("deliverable") is False:
            continue  # known bad: never offer it
        fallback = fallback or {"email": email, "name": name, "verified": False, "source": source,
                                "verification": verification}
    return fallback
