"""Pure helpers over hr_contacts documents: email labels, role ranking, email patterns, company domain. No I/O."""
import re
from collections import Counter
from datetime import datetime, timedelta, timezone

from .extract import (domain_in, domain_looks_like_company, email_domain, is_free_mail, is_not_company_domain,
                      squash)

LABELS = ("verified", "likely", "untested", "unverifiable", "invalid")
REVERIFY_DAYS = 30

PATTERNS = ("{first}.{last}", "{first}", "{f}{last}", "{first}{l}", "{first}_{last}", "{last}.{first}", "{first}{last}")

PLACEHOLDER_FIRST = {"", "hr", "hiring", "recruiter", "recruitment", "talent", "team", "careers", "admin"}
PLACEHOLDER_LAST = {"", "recruiter", "manager", "team", "department", "dept", "admin", "executive", "hr"}

RECRUITER_RE = re.compile(r"talent acquisition|talent partner|talent|recruit|\bhr\b|\bhrbp\b|human resource|"
                          r"people (?:ops|operations|partner|& culture|and culture|team|success)|staffing|"
                          r"hiring (?:specialist|lead|partner)|\bta\b", re.I)
MANAGER_RE = re.compile(r"hiring manager|engineering manager|head of|founder|co-?founder|\bcto\b|\bceo\b|\bvp\b|"
                        r"vice president|director|\bowner\b|managing partner|tech(?:nical)? lead|delivery manager", re.I)
ENGINEER_RE = re.compile(r"engineer|developer|programmer|\bsde\b|architect|analyst|designer|intern\b|consultant", re.I)

LEADER_RE = re.compile(r"hiring manager|engineering manager|head of (?:engineering|technology|tech|product|people)|"
                       r"founder|co-?founder|\bcto\b|\bceo\b|managing director|\bowner\b|director of engineering|"
                       r"vp(?: of)? engineering", re.I)

CITY_ALIASES = {"bangalore": "bengaluru", "gurgaon": "gurugram", "bombay": "mumbai", "new delhi": "delhi"}

# An SMTP 5xx that says "we do not talk to YOU" tells nothing about the address.
BLOCK_RE = re.compile(r"block|blacklist|black list|listed|spamhaus|5\.7\.\d|service unavailable|client host|"
                      r"reputation|policy|polic|denied|not allowed|relay|banned|rbl|dnsbl|spam|refused|"
                      r"ip address|access denied by", re.I)
UNKNOWN_USER_RE = re.compile(r"5\.1\.1\b|5\.1\.10|5\.4\.1|user unknown|unknown user|does(?: not|n't) exist|no such|"
                             r"recipient (?:address )?rejected|invalid recipient|not found|unknown recipient|"
                             r"mailbox unavailable|no mailbox|invalid mailbox|address rejected", re.I)


def classify_smtp(code, message=""):
    """-> deliverable | invalid | blocked | unknown. Only an address-specific rejection counts as invalid."""
    msg = str(message or "")
    try:
        code = int(code)
    except (TypeError, ValueError):
        code = 0
    if code in (250, 251):
        return "deliverable"
    if 500 <= code < 600:
        if UNKNOWN_USER_RE.search(msg):
            return "invalid"
        if BLOCK_RE.search(msg) or code in (500, 552, 554):
            return "blocked"
        if code in (550, 551, 553, 501):
            return "invalid"
        return "blocked"
    return "unknown"


def parse_dt(value):
    """ISO string or datetime -> naive UTC datetime (None when unparseable)."""
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).replace(tzinfo=None) if value.tzinfo else value
    if isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt
        except ValueError:
            return None
    return None


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _s(v):
    return v.strip() if isinstance(v, str) else ""


def doc_emails(doc):
    """Every address stored on a contact, lowercased, primary first."""
    out = []
    for key in ("proEmail", "linkedinEmail", "email"):
        e = _s(doc.get(key)).lower()
        if "@" in e and e not in out:
            out.append(e)
    for item in doc.get("emails") or []:
        e = _s(item.get("email") if isinstance(item, dict) else item).lower()
        if "@" in e and e not in out:
            out.append(e)
    return out


def primary_email(doc):
    emails = doc_emails(doc)
    return emails[0] if emails else None


def _verified_address(doc):
    """The address the document's verification fields talk about."""
    return (_s(doc.get("verifiedEmail")) or _s(doc.get("proEmail"))).lower()


def label_for(doc, email=None):
    """
    Email label for one address of a contact. `verified` needs a real SMTP acceptance on a non-catch-all
    server with a recorded check; the dashboard's "missing status = deliverable" and the SMTP_VERIFIED tag
    (added on send) are ignored on purpose.
    """
    email = (email or primary_email(doc) or "").lower()
    if not email:
        return None
    if email != _verified_address(doc):
        # the verification fields talk about another address; a rejection recorded earlier still counts
        rejected = {_s(e).lower() for e in doc.get("rejectedEmails") or []}
        return "invalid" if email in rejected else "untested"
    checked = bool(doc.get("verifiedAt") or _s(doc.get("smtpStatus")))
    catch_all = doc.get("isCatchAll") is True
    stored = doc.get("emailLabel")
    if stored in LABELS:
        if stored == "verified":
            if catch_all:
                return "unverifiable"
            return "verified" if doc.get("verifiedAt") else "untested"
        return stored
    status = _s(doc.get("verificationStatus")).lower()
    if catch_all or status == "catch_all":
        return "unverifiable"
    if status == "deliverable":
        return "verified" if checked else "untested"
    if status == "undeliverable":
        smtp = _s(doc.get("smtpStatus"))
        if not smtp or smtp.lower().startswith("no mx") or "no domain" in smtp.lower():
            return "invalid"
        m = re.match(r'\s*(\d{3})\s*(.*)', smtp, re.S)
        if m and classify_smtp(m.group(1), m.group(2)) != "invalid":
            return "unverifiable"  # the server blocked or dropped the probe; the address itself was never judged
        return "invalid"
    return "untested"


def is_real_address(doc, email):
    """
    True when the address is evidence of how the company writes its emails. The old enrichment stored
    permutation guesses in proEmail, so an address with a legacy verification status counts only when the
    server really accepted it.
    """
    label = label_for(doc, email)
    if label == "verified":
        return True
    if label in ("invalid", "likely", None):
        return False
    source = doc.get("contactSource")
    if source == "web_search":
        return False
    if not source and (email or "").lower() == _verified_address(doc) and _s(doc.get("verificationStatus")):
        return False
    return True


def checked_recently(doc, email, days=REVERIFY_DAYS, now=None):
    if (email or "").lower() != _verified_address(doc):
        return False
    at = parse_dt(doc.get("verifiedAt"))
    return bool(at and (now or utcnow()) - at < timedelta(days=days))


def needs_verify(doc, email, now=None):
    """Verify once: never an address already verified, rejected, or checked in the last 30 days."""
    label = label_for(doc, email)
    return label in ("untested", "unverifiable", "likely") and not checked_recently(doc, email, now=now)


def is_placeholder(doc):
    first, last = _s(doc.get("firstName")).lower(), _s(doc.get("lastName")).lower()
    return first in PLACEHOLDER_FIRST and (last in PLACEHOLDER_LAST or first == "")


def has_real_name(doc):
    from .extract import is_plausible_person_name
    full = " ".join(x for x in (_s(doc.get("firstName")), _s(doc.get("lastName"))) if x)
    return not is_placeholder(doc) and is_plausible_person_name(full) and len(name_token(doc.get("firstName"))) >= 2 and _s(doc.get("firstName")).lower() != "hr"


def contact_title(doc):
    return _s(doc.get("job_title")) or _s(doc.get("occupation"))


def job_city(job):
    loc = _s(job.get("Location") or job.get("location")).lower()
    city = re.split(r'[,/|(\-]', loc)[0].strip() if loc else ""
    return CITY_ALIASES.get(city, city)


def role_score(doc):
    title = f"{_s(doc.get('job_title'))} {_s(doc.get('occupation'))}"
    if RECRUITER_RE.search(title):
        return 100
    if MANAGER_RE.search(title):
        return 60
    if ENGINEER_RE.search(title):
        return 20
    return 35


def role_evidence(title, small_company=False):
    """
    Why this title makes the person a sensible target: "recruiter" (recruiter / HR / talent / people ops),
    "leader" (founder, CTO, hiring / engineering manager; accepted only for a small company), or None.
    """
    t = _s(title)
    if not t:
        return None
    if RECRUITER_RE.search(t):
        return "recruiter"
    if small_company and LEADER_RE.search(t):
        return "leader"
    return None


LABEL_RANK = {"verified": 3, "untested": 2, "likely": 1, "unverifiable": 1, "invalid": -1, None: -1}


def contact_score(doc, city="", label=None):
    score = role_score(doc)
    loc = _s(doc.get("location")).lower()
    for alias, canon in CITY_ALIASES.items():
        loc = loc.replace(alias, canon)
    if city and len(city) >= 3 and city in loc:
        score += 15
    score += {"verified": 25, "untested": 8, "likely": 6, "unverifiable": 4}.get(label, 0)
    if doc.get("contactSource") == "manual":
        score += 40  # an address the user typed in beats anything the finder guessed
    return score


def rank_contacts(docs, city="", with_email=True):
    """Best first. with_email=True keeps only contacts that have a usable (non-invalid) address."""
    rows = []
    for d in docs:
        email = label = None
        for e in doc_emails(d):
            lab = label_for(d, e)
            if lab != "invalid":
                email, label = e, lab
                break
        if with_email and not email:
            continue
        if not with_email and (email or not has_real_name(d)):
            continue
        at = parse_dt(d.get("verifiedAt"))
        rows.append((contact_score(d, city, label), at.timestamp() if at else 0.0, d, email, label))
    rows.sort(key=lambda r: (r[0], r[1]), reverse=True)
    return [(d, email, label, score) for score, _, d, email, label in rows]


# --- email patterns -----------------------------------------------------------------------------------

def name_token(value):
    return re.sub(r'[^a-z]', '', _s(value).lower())


def build_email(pattern, first, last, domain):
    f, l = name_token(first), name_token(_s(last).split(" ")[-1] if _s(last) else "")
    if not f or not domain or pattern not in PATTERNS:
        return None
    if ("{last}" in pattern or "{l}" in pattern) and not l:
        return None
    local = (pattern.replace("{first}", f).replace("{last}", l).replace("{f}", f[0]).replace("{l}", l[:1]))
    return f"{local}@{domain}"


def derive_pattern(first, last, email):
    domain = email_domain(email)
    for last_variant in {_s(last), _s(last).split(" ")[-1] if _s(last) else ""}:
        for p in PATTERNS:
            if build_email(p, first, last_variant, domain) == (email or "").lower():
                return p
    return None


def learn_patterns(docs, domain):
    """[{pattern, count, verifiedCount}] from every named contact with an address on the domain, most common first."""
    counts, verified = Counter(), Counter()
    for d in docs:
        if not has_real_name(d):
            continue
        for e in doc_emails(d):
            if email_domain(e) != domain or not is_real_address(d, e):
                continue
            p = derive_pattern(d.get("firstName"), d.get("lastName"), e)
            if p:
                counts[p] += 1
                if label_for(d, e) == "verified":
                    verified[p] += 1
                break
    return sort_patterns([{"pattern": p, "count": c, "verifiedCount": verified[p]} for p, c in counts.items()])


def sort_patterns(patterns):
    return sorted(patterns, key=lambda p: (1 if p.get("status") == "invalidated" else 0,
                                           -p.get("verifiedCount", 0), -p.get("count", 0),
                                           PATTERNS.index(p["pattern"]) if p["pattern"] in PATTERNS else 99))


def merge_patterns(stored, learned):
    by = {}
    for p in list(stored or []) + list(learned or []):
        if not isinstance(p, dict) or p.get("pattern") not in PATTERNS:
            continue
        cur = by.setdefault(p["pattern"], {"pattern": p["pattern"], "count": 0, "verifiedCount": 0})
        cur["count"] = max(cur["count"], int(p.get("count") or 0))
        cur["verifiedCount"] = max(cur["verifiedCount"], int(p.get("verifiedCount") or 0))
        if p.get("status") == "invalidated":
            cur["status"] = "invalidated"
        if p.get("bouncedCount"):
            cur["bouncedCount"] = max(int(cur.get("bouncedCount") or 0), int(p["bouncedCount"]))
    return sort_patterns(list(by.values()))


def candidate_emails(first, last, domain, patterns=None, limit=4):
    """Learned patterns first, then the verifier's common permutations. At most `limit` addresses."""
    out = []
    active_patterns = [p for p in (patterns or []) if p.get("pattern") in PATTERNS and p.get("status") != "invalidated"]
    for p in sort_patterns(active_patterns):
        e = build_email(p["pattern"], first, last, domain)
        if e and e not in out:
            out.append(e)
    try:
        from email_verifier import generate_ranked_permutations
        common = [c["email"] for c in generate_ranked_permutations(_s(first), _s(last).split(" ")[-1] if _s(last) else "", domain)]
    except Exception:  # noqa: BLE001
        common = [e for e in (build_email(p, first, last, domain) for p in PATTERNS) if e]
    for e in common:
        if e not in out:
            out.append(e)
    return out[:limit]


# --- company domain -----------------------------------------------------------------------------------

def host_of(url):
    u = _s(url).lower()
    if not u:
        return ""
    u = re.sub(r'^[a-z]+://', '', u)
    host = re.split(r'[/?#:\s]', u)[0]
    host = host[4:] if host.startswith("www.") else host
    return host if re.match(r'^[a-z0-9-]+(\.[a-z0-9-]+)+$', host) else ""


def is_guess_domain(domain, company_name, normalized=""):
    """The old enrichment wrote `<companyname>.com` as the website without checking it."""
    d = (domain or "").lower()
    return d in {squash(company_name) + ".com", squash(normalized) + ".com"}


def fast_domain(company_name, normalized, contacts, cd_doc=None, post=None):
    """
    Pass-1 domain choice, no network. -> (domain, source, trusted). `guess` is never trusted here; pass 3
    checks MX before using it.
    """
    if cd_doc and cd_doc.get("domain") and cd_doc.get("mxOk"):
        return cd_doc["domain"], "cache", True
    post = post or {}
    for e in post.get("emails") or []:
        dom = email_domain(e)
        if not is_free_mail(dom) and domain_looks_like_company(dom, company_name):
            return dom, "job_post", True
    for link in post.get("links") or []:
        host = host_of(link)
        if host and not is_not_company_domain(host) and domain_looks_like_company(host, company_name):
            return host, "job_post", True
    doms = Counter()
    for d in contacts:
        for e in doc_emails(d):
            dom = email_domain(e)
            if dom and not is_free_mail(dom) and not is_not_company_domain(dom) and is_real_address(d, e):
                doms[dom] += 1
    if doms:
        return doms.most_common(1)[0][0], "contact", True
    sites = Counter(h for h in (host_of(d.get("company_website")) for d in contacts)
                    if h and not is_not_company_domain(h) and not is_free_mail(h))
    for host, _ in sites.most_common():
        if not is_guess_domain(host, company_name, normalized):
            return host, "contact", True
    if sites:
        return sites.most_common(1)[0][0], "guess", False
    return None, None, False


def same_person(doc, first, last):
    return bool(first) and name_token(doc.get("firstName")) == name_token(first) and \
        (not last or name_token(doc.get("lastName")) == name_token(last))


__all__ = [n for n in dir() if not n.startswith("_")] + ["domain_in"]
