"""Regex-only extraction of a recruiter contact from a job post. No I/O."""
import re

EMAIL_RE = re.compile(r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+')
IMAGE_EXT = (".png", ".jpg", ".jpeg", ".svg", ".gif", ".webp", ".bmp", ".ico")
NOREPLY_RE = re.compile(r'^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster|notifications?|'
                        r'alerts?|job-?alerts?|unsubscribe|bounces?|abuse|privacy)\b', re.I)

FREE_MAIL = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "yahoo.co.in",
             "yahoo.in", "ymail.com", "rediffmail.com", "icloud.com", "protonmail.com", "proton.me", "aol.com",
             "msn.com", "mail.com", "zohomail.in", "zohomail.com", "outlook.in", "live.in"}

# Sites that carry other people's content and are never the employer's own mail/web domain for a job post:
# job boards, social networks, data brokers, ATS hosts, link shorteners, asset hosts. Real employers that
# also run consumer products (google.com, apple.com, github.com, bloomberg.com, workday.com) are NOT here.
JOB_BOARD_SOCIAL_DOMAINS = {
    "linkedin.com", "lnkd.in", "naukri.com", "naukrigulf.com", "indeed.com", "glassdoor.com", "glassdoor.co.in",
    "ambitionbox.com", "hirist.com", "hirist.tech", "foundit.in", "monster.com", "monsterindia.com", "shine.com",
    "instahyre.com", "wellfound.com", "angel.co", "cutshort.io", "internshala.com", "timesjobs.com", "iimjobs.com",
    "simplyhired.com", "ziprecruiter.com", "crunchbase.com", "zoominfo.com", "wikipedia.org", "facebook.com",
    "twitter.com", "x.com", "instagram.com", "youtube.com", "bing.com", "duckduckgo.com",
    "justdial.com", "apollo.io", "rocketreach.co", "signalhire.com", "contactout.com", "lusha.com",
    "medium.com", "quora.com", "reddit.com", "bit.ly", "greenhouse.io", "lever.co",
    "myworkdayjobs.com", "smartrecruiters.com", "ashbyhq.com", "zohorecruit.com", "freshteam.com", "keka.com",
    "darwinbox.in", "tracxn.com", "zaubacorp.com", "tofler.in", "indiamart.com", "example.com", "sentry.io",
    "wixpress.com", "w3.org", "schema.org", "play.google.com", "whatsapp.com", "wa.me", "t.me",
    "forms.gle", "docs.google.com", "sites.google.com", "drive.google.com", "tinyurl.com", "pinterest.com",
    "dnb.com", "owler.com", "pitchbook.com", "f6s.com", "yourstory.com", "economictimes.indiatimes.com",
    "mca.gov.in", "stackoverflow.com", "zhihu.com", "github.io", "godaddy.com", "sedo.com", "hugedomains.com",
}
NOT_COMPANY_DOMAINS = JOB_BOARD_SOCIAL_DOMAINS  # old name, kept for callers

GENERIC_LOCAL = {"hr", "hrd", "careers", "career", "jobs", "job", "info", "team", "talent", "recruit", "recruiter",
                 "recruitment", "recruiting", "hiring", "admin", "contact", "support", "sales", "hello", "work", "india",
                 "global", "resume", "resumes", "cv", "mail", "office", "people", "ta", "apply", "join", "enquiry", "help",
                 "hrteam", "hrindia", "talentacquisition", "joinus", "workwithus", "connect", "enquiries", "humanresources"}
GENERIC_PREFIX_RE = re.compile(r'^(?:hr|careers?|jobs?|recruit(?:ment|ing|er)?s?|talent|hiring|resumes?|info|contact|apply)'
                               r'(?:[._\-]?(?:team|india|global|desk|dept|us|in|uk|apac|\d{1,3}))?$', re.I)
HR_LOCAL_RE = re.compile(r'hr|career|recruit|talent|job|hiring|people|resume|cv', re.I)

LINKEDIN_RE = re.compile(r'(?:https?://)?(?:[a-z]{2,3}\.)?linkedin\.com/in/([A-Za-z0-9\-_%]+)', re.I)
URL_RE = re.compile(r'https?://[^\s<>"\')\]]+', re.I)

PHONE_PREFIXED_RE = re.compile(r'(?<![\d+])(?:\+91|0091|91|0)[\s\-]*([6-9]\d{4})[\s\-]?(\d{5})(?!\d)')
PHONE_KEYWORD_RE = re.compile(r'(?i:whatsapp|call|contact|ph|phone|mobile|mob|tel)[^\d\n]{0,25}(?<!\d)([6-9]\d{4})[\s\-]?(\d{5})(?!\d)')

_NAME = r"((?:[A-Z][a-z]+\.?)(?:[ \t]+[A-Z][a-z]+){0,3})(?![a-z])"
_LABELS = (r"contact[ \t]+person|contact[ \t]+name|recruiter[ \t]+name|recruiter|hr[ \t]+name|hr[ \t]+contact|"
           r"hr[ \t]+manager|hiring[ \t]+manager|point[ \t]+of[ \t]+contact|spoc|contact|hr")
_PHRASES = (r"posted[ \t]+by|job[ \t]+poster|reach[ \t]+out[ \t]+to|connect[ \t]+with|get[ \t]+in[ \t]+touch[ \t]+with|"
            r"(?:cv|resume|profile)s?[ \t]+to|write[ \t]+to|mail[ \t]+to|speak[ \t]+(?:to|with)|whatsapp")
NAME_LABEL_RE = re.compile(r'\b(?i:' + _LABELS + r')[ \t]*[:\-–][ \t]*(?:(?i:mr|ms|mrs|dr)\.?[ \t]+)?' + _NAME)
NAME_PHRASE_RE = re.compile(r'\b(?i:' + _PHRASES + r')[ \t]*[:\-–]?[ \t]*(?:(?i:mr|ms|mrs|dr)\.?[ \t]+)?' + _NAME)
HIRING_TEAM_RE = re.compile(r'meet the hiring team', re.I)
FULL_NAME_LINE_RE = re.compile(r"^[A-Z][a-zA-Z.']+(?: [A-Z][a-zA-Z.']+){0,3}$")

# A captured "name" stops at the first of these words; a name made only of them is rejected.
NAME_STOP = {"us", "our", "the", "team", "email", "mail", "phone", "number", "details", "human", "resources",
             "resource", "hiring", "manager", "recruiter", "recruitment", "talent", "acquisition", "department",
             "dept", "now", "here", "me", "info", "information", "via", "whats", "whatsapp", "senior", "lead",
             "head", "director", "executive", "associate", "hr", "at", "on", "for", "and", "with", "your", "you",
             "immediately", "today", "directly", "company", "name", "person", "no", "not", "available", "linkedin",
             "naukri", "indeed", "apply", "job", "jobs", "careers", "please", "kindly", "this", "that", "pvt",
             "ltd", "technologies", "solutions", "services", "india", "confidential", "partner", "specialist",
             "mr", "ms", "mrs", "dr", "share", "send", "call", "contact", "immediate", "joiners", "joiner"}
# Job / department / common words that are never a person's name (checked on every token and on the whole name).
NOT_A_NAME = NAME_STOP | {
    "business", "development", "operations", "operation", "sales", "marketing", "engineering", "engineer", "software",
    "product", "finance", "accounts", "account", "admin", "administration", "management", "support", "customer",
    "service", "technical", "technology", "digital", "data", "analytics", "design", "research", "legal", "people",
    "culture", "staff", "staffing", "employee", "employees", "candidate", "candidates", "applicant", "applicants",
    "api", "apis", "platform", "cloud", "global", "general", "group", "office", "branch", "desk", "center", "centre",
    "career", "careers", "work", "team", "teams", "member", "members", "officer", "analyst", "consultant", "developer",
    "intern", "internship", "fresher", "freshers", "remote", "hybrid", "onsite", "location", "salary", "benefits",
    "experience", "skills", "requirements", "responsibilities", "role", "position", "opening", "openings", "vacancy",
    "interested", "candidates", "interview", "screening", "referral", "referrals", "other", "any", "all", "more",
    "details", "below", "above", "link", "website", "site", "page", "portal", "form", "id", "ids", "co", "inc",
    "llc", "limited", "private", "corp", "corporation", "enterprise", "enterprises", "systems", "labs", "ai",
    "tech", "infotech", "consulting", "consultancy", "agency", "network", "networks", "software", "startup",
    "growth", "revenue", "strategy", "success", "delivery", "program", "project", "projects", "executive",
    "hrbp", "ta", "vp", "ceo", "cto", "coo", "cfo", "founder", "cofounder", "co-founder", "president", "chief"}


def is_plausible_person_name(name, company=""):
    """True only when `name` looks like a real person: capitalised alphabetic tokens, none a job/department/common word
    or part of the company name, and not a single short generic word."""
    toks = [t.strip(".,:;") for t in re.split(r"\s+", (name or "").strip()) if t.strip(".,:;")]
    if not toks or len(toks) > 4:
        return False
    comp = {t for t in re.split(r"[^a-z0-9]+", (company or "").lower()) if len(t) >= 2}
    for t in toks:
        if not re.match(r"^[A-Z][a-zA-Z']+$", t) or len(t) < 2:
            return False
        if t.lower() in NOT_A_NAME or t.lower() in comp:
            return False
    return True

TEXT_FIELDS = ("Description", "description", "JobDescription", "text", "Text", "rawText")
EMAIL_FIELDS = ("ContactEmail", "contactEmail", "recruiterEmail", "RecruiterEmail", "posterEmail", "hrEmail", "HREmail")
PHONE_FIELDS = ("ContactPhone", "contactPhone", "recruiterPhone", "RecruiterPhone")
NAME_FIELDS = ("recruiterName", "RecruiterName", "posterName", "PosterName", "ContactName", "contactName",
               "hiringManager", "HiringManager", "hrName", "HRName", "postedBy", "PostedBy")
TITLE_FIELDS = ("recruiterTitle", "RecruiterTitle", "posterTitle", "PosterTitle")
LINK_FIELDS = ("recruiterUrl", "RecruiterUrl", "posterUrl", "PosterUrl", "recruiterLinkedin", "RecruiterLinkedIn",
               "posterLinkedin", "ContactLinkedIn", "contactLinkedin")


def email_domain(email):
    return email.rsplit("@", 1)[-1].lower() if email and "@" in email else ""


def domain_in(domain, domains):
    d = (domain or "").lower()
    return any(d == x or d.endswith("." + x) for x in domains)


def is_free_mail(domain):
    return domain_in(domain, FREE_MAIL)


def is_not_company_domain(domain):
    """True for job boards / social networks / link and asset hosts (never for a real employer's own domain)."""
    return domain_in(domain, JOB_BOARD_SOCIAL_DOMAINS)


def is_generic_mailbox(email):
    """hr@, careers@, jobs@, recruitment@, talent@, info@ ...: a shared mailbox, not a person."""
    local = (email or "").split("@")[0].lower()
    return bool(local) and (local in GENERIC_LOCAL or bool(GENERIC_PREFIX_RE.match(local)))


def squash(text):
    return re.sub(r'[^a-z0-9]', '', (text or "").lower())


def domain_label(domain):
    parts = [p for p in (domain or "").lower().split(".") if p and p != "www"]
    if len(parts) >= 3 and parts[-2] in ("co", "com", "org", "net", "ac", "gov"):
        return parts[-3]
    return parts[-2] if len(parts) >= 2 else (parts[0] if parts else "")


def domain_looks_like_company(domain, company_name):
    """True when the domain's main label visibly belongs to the company name (acme.io <-> 'Acme Labs Pvt Ltd')."""
    label = domain_label(domain)
    name = squash(company_name)
    if len(label) < 3 or not name:
        return False
    if label in name or name in label:
        return True
    tokens = [t for t in re.split(r'[^a-z0-9]+', (company_name or "").lower()) if len(t) >= 4]
    if any(t in label for t in tokens):
        return True
    initials = "".join(t[0] for t in re.split(r'[^a-z0-9]+', (company_name or "").lower()) if t)
    return len(initials) >= 3 and label == initials


def normalize_phone(a, b):
    return f"+91{a}{b}"


def normalize_linkedin(slug):
    return "https://www.linkedin.com/in/" + slug.strip("/")


def split_name(name):
    parts = [p for p in re.split(r'\s+', (name or "").strip()) if p]
    if not parts:
        return "", ""
    return parts[0], " ".join(parts[1:])


def clean_person_name(raw):
    """Trim a captured name at the first non-name word. Returns '' when nothing name-like is left."""
    out = []
    for tok in re.split(r'\s+', (raw or "").strip()):
        t = tok.strip(".,:;")
        if not t or t.lower() in NOT_A_NAME or not re.match(r"^[A-Z][a-zA-Z']+$", t):
            break
        out.append(t)
    return " ".join(out[:3])


def find_emails(text, own_emails=()):
    """All acceptable emails in the text, lowercased, in order of appearance."""
    own = {e.lower() for e in own_emails if e}
    out = []
    for m in EMAIL_RE.findall(text or ""):
        e = m.strip(".,;:-").lower()
        local, _, dom = e.partition("@")
        if not local or "." not in dom or e in out or e in own:
            continue
        if e.endswith(IMAGE_EXT) or re.search(r'@\d+x\b', e) or NOREPLY_RE.match(local):
            continue
        if is_not_company_domain(dom):
            continue
        out.append(e)
    return out


def find_phones(text):
    out = []
    for rx in (PHONE_PREFIXED_RE, PHONE_KEYWORD_RE):
        for m in rx.finditer(text or ""):
            p = normalize_phone(m.group(1), m.group(2))
            if p not in out:
                out.append(p)
    return out


def find_linkedin_urls(text):
    out = []
    for m in LINKEDIN_RE.finditer(text or ""):
        u = normalize_linkedin(m.group(1))
        if u not in out:
            out.append(u)
    return out


def find_links(text):
    return [u.rstrip(".,;") for u in URL_RE.findall(text or "")]


def find_names(text):
    """[(name, title, how)] for people named as the contact in the post."""
    out = []
    text = text or ""
    m = HIRING_TEAM_RE.search(text)
    if m:
        lines = [ln.strip() for ln in text[m.end():m.end() + 400].split("\n") if ln.strip()]
        for i, ln in enumerate(lines[:3]):
            name = clean_person_name(ln) if FULL_NAME_LINE_RE.match(ln) else ""
            if name:
                title = ""
                for nxt in lines[i + 1:i + 5]:
                    if re.match(r'^(1st|2nd|3rd\+?|·|job poster|message|verified.*)$', nxt, re.I) or len(nxt) < 4:
                        continue
                    title = nxt[:120]
                    break
                out.append((name, title, "LinkedIn 'Meet the hiring team'"))
                break
    for rx, how in ((NAME_LABEL_RE, "contact label in job post"), (NAME_PHRASE_RE, "phrase in job post")):
        for m in rx.finditer(text):
            name = clean_person_name(m.group(1))
            if rx is NAME_PHRASE_RE and len(name.split()) < 2:
                continue  # "whatsapp Business API" etc.: a phrase match needs first + last name
            if name and name not in [n for n, _, _ in out]:
                out.append((name, "", how))
    return out


def name_from_email(email):
    local = email.split("@")[0]
    m = re.match(r'^([a-z]{2,})[._]([a-z]{2,})$', local)
    if not m or m.group(1) in GENERIC_LOCAL or m.group(2) in GENERIC_LOCAL:
        return "", ""
    return m.group(1).capitalize(), m.group(2).capitalize()


def _first(job, keys):
    for k in keys:
        v = job.get(k)
        if isinstance(v, str) and v.strip():
            return v.strip(), k
    return "", ""


def job_text(job):
    return "\n".join(str(job[k]) for k in TEXT_FIELDS if job.get(k))


def extract_post_contact(job, own_emails=(), known_domain=None):
    """
    Returns {email, emails, phone, linkedinUrl, linkedinUrls, name, firstName, lastName, title, links, evidence,
    freeMail, onCompanyDomain}. Values are None when absent. Pure function.
    """
    company = job.get("Company") or job.get("company") or ""
    text = job_text(job)
    evidence = []

    scored = []
    field_email, fkey = _first(job, EMAIL_FIELDS)
    candidates = [(e, f"job field {fkey}") for e in find_emails(field_email, own_emails)]
    candidates += [(e, "job post text") for e in find_emails(text, own_emails)]
    seen = set()
    for pos, (e, where) in enumerate(candidates):
        if e in seen:
            continue
        seen.add(e)
        dom = email_domain(e)
        own_dom = bool(known_domain and domain_in(dom, {known_domain})) or domain_looks_like_company(dom, company)
        score = 1 if is_free_mail(dom) else (3 if own_dom else 2)
        if HR_LOCAL_RE.search(e.split("@")[0]):
            score += 0.5
        scored.append((-score, pos, e, where, own_dom))
    scored.sort()
    email = where = None
    own_dom = False
    if scored:
        _, _, email, where, own_dom = scored[0]
        evidence.append(f"email {email} from {where}")
        if is_free_mail(email_domain(email)):
            evidence.append("email is a free-mail address, not on the company domain")
        elif not own_dom:
            evidence.append("email domain does not obviously belong to the company (may be an agency)")

    field_phone, pkey = _first(job, PHONE_FIELDS)
    phones = find_phones(field_phone) or ([field_phone] if re.sub(r'\D', '', field_phone)[-10:-9] in tuple("6789") and len(re.sub(r'\D', '', field_phone)) >= 10 else [])
    if phones:
        evidence.append(f"phone from job field {pkey}")
    else:
        phones = find_phones(text)
        if phones:
            evidence.append("phone from job post text")

    field_link, lkey = _first(job, LINK_FIELDS)
    urls = find_linkedin_urls(field_link)
    if urls:
        evidence.append(f"LinkedIn profile from job field {lkey}")
    else:
        urls = find_linkedin_urls(text)
        if urls:
            evidence.append("LinkedIn profile link in job post text")

    name = title = ""
    field_name, nkey = _first(job, NAME_FIELDS)
    if field_name and is_plausible_person_name(clean_person_name(field_name), company):
        name = clean_person_name(field_name)
        title, _ = _first(job, TITLE_FIELDS)
        evidence.append(f"name from job field {nkey}")
    else:
        names = find_names(text)
        names = [n for n in names if is_plausible_person_name(n[0], company)]
        if names and email and len(names) > 1:  # prefer the person whose first name is in the email address
            local = email.split("@")[0]
            names.sort(key=lambda n: 0 if n[0].split()[0].lower() in local else 1)
        if names:
            name, title, how = names[0]
            evidence.append(f"name '{name}' from {how}")
    first, last = split_name(name)
    if not name and email:
        first, last = name_from_email(email)
        if first and is_plausible_person_name(f"{first} {last}", company):
            name = f"{first} {last}"
            evidence.append("name inferred from the email address")

    return {
        "email": email, "emails": [s[2] for s in scored], "phone": phones[0] if phones else None,
        "linkedinUrl": urls[0] if urls else None, "linkedinUrls": urls,
        "name": name or None, "firstName": first or None, "lastName": last or None, "title": title or None,
        "links": find_links(text), "evidence": evidence,
        "freeMail": bool(email and is_free_mail(email_domain(email))), "onCompanyDomain": bool(email and own_dom),
    }
