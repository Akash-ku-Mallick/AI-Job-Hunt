"""The one result shape every caller gets."""
from . import contacts as C
from .extract import domain_in, domain_looks_like_company, is_generic_mailbox

SOURCES = ("job_post", "database", "ai", "apollo", "derived_domain", "web_search", "smtp")
SYNTHETIC_TITLES = {"recruiting / hiring team"}
MAILBOX_REASON = "shared hiring mailbox, not a named person"


def blank(reason=None):
    return {
        "found": False, "pass": None,
        "contact": {"name": None, "firstName": None, "title": None, "email": None, "phone": None,
                    "linkedinUrl": None, "contactId": None, "kind": None},
        "emailLabel": None, "reason": reason, "evidence": [],
        "company": {"name": None, "normalized": None, "domain": None, "domainSource": None},
        "timingsMs": {"pass1": 0, "pass2": 0, "total": 0},
        "background": {"state": "none", "taskId": None, "what": []},
        "sources": [], "warnings": [], "domainMatchesCompany": None,
    }


def _v(value):
    if isinstance(value, list):
        value = value[0] if value else None
    return value.strip() if isinstance(value, str) and value.strip() else None


def _title(value):
    t = _v(value)
    return None if t and t.lower() in SYNTHETIC_TITLES else t


def contact_view(doc, email=None):
    """hr_contacts document -> result.contact. Placeholder names ("HR Recruiter") are reported as no name."""
    real = C.has_real_name(doc)
    first = _v(doc.get("firstName")) if real else None
    name = " ".join(x for x in (first, _v(doc.get("lastName"))) if x) if real else None
    ret = {"name": name, "firstName": first, "title": _title(C.contact_title(doc)), "email": email,
           "phone": _v(doc.get("phoneNumbers")) or _v(doc.get("proPhone")) or _v(doc.get("phone")),
           "linkedinUrl": _v(doc.get("linkedinUrl")),
           "contactId": str(doc["_id"]) if doc.get("_id") is not None else None, "kind": None}
    if doc.get("delivery"):
        ret["delivery"] = doc["delivery"]
    if doc.get("deliveryStatus"):
        ret["deliveryStatus"] = doc["deliveryStatus"]
    return ret


def person_view(person, email=None):
    """A person that is not (yet) a stored contact -> result.contact."""
    first, last = _v(person.get("firstName")), _v(person.get("lastName"))
    from .extract import is_plausible_person_name
    if not is_plausible_person_name(" ".join(x for x in (first, last) if x)):
        first = last = None  # a bad name never reaches the draft ("Hi Business,")
    return {"name": " ".join(x for x in (first, last) if x) or None, "firstName": first,
            "title": _title(person.get("title")), "email": email, "phone": _v(person.get("phone")),
            "linkedinUrl": _v(person.get("linkedinUrl")),
            "contactId": str(person["contactId"]) if person.get("contactId") else None, "kind": None}


def add_source(res, *names):
    for n in names:
        if n in SOURCES and n not in res["sources"]:
            res["sources"].append(n)


def warn(res, text):
    if text and text not in res["warnings"]:
        res["warnings"].append(text)


def domain_matches(email, company_name, company_domain=None):
    """True / False / None (no email). Free-mail and unrelated domains are False."""
    dom = C.email_domain(email)
    if not dom:
        return None
    if C.is_free_mail(dom):
        return False
    if company_domain and (domain_in(dom, {company_domain}) or domain_in(company_domain, {dom})):
        return True
    return bool(domain_looks_like_company(dom, company_name or ""))


def finalize(res):
    """Fill the derived fields (contact.kind, warnings, domainMatchesCompany). Pure; safe to call twice."""
    c = res.setdefault("contact", {})
    c.setdefault("kind", None)
    res.setdefault("sources", [])
    res.setdefault("warnings", [])
    email, name = c.get("email"), c.get("name")
    if email and not name and is_generic_mailbox(email):
        c["kind"] = "mailbox"
    elif name or email:
        c["kind"] = "person"
    else:
        c["kind"] = None
    if c["kind"] == "mailbox":
        c["title"] = None
        warn(res, MAILBOX_REASON)
        if res.get("reason") and "mailbox" not in res["reason"]:
            res["reason"] = f"{MAILBOX_REASON}; {res['reason']}"[:240]
    elif email and is_generic_mailbox(email):
        warn(res, "the address is a shared mailbox (not this person's own address)")
    company = res.get("company") or {}
    trusted_domain = company.get("domain") if company.get("domainSource") not in (None, "guess") else None
    res["domainMatchesCompany"] = domain_matches(email, company.get("name"), trusted_domain)
    if email and C.is_free_mail(C.email_domain(email)):
        warn(res, "email is on a free-mail domain; it may be an agency or a personal inbox")
    elif email and res["domainMatchesCompany"] is False:
        warn(res, f"email domain {C.email_domain(email)} does not match the company; it may be an agency or a sister brand")
    return res
