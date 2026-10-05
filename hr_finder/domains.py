"""
Free, deterministic company-domain resolver for pass 3 (runs before any search).

  "Codinova Technologies" -> candidates codinova.com, codinovatechnologies.com, codinova.in, ...
  -> MX check for all candidates in parallel -> fetch the homepages of the ones with MX (https, 4 s, 200 KB,
     at most 6, in parallel) -> accept those whose <title> / og:site_name / visible text carries the company's distinctive word(s)
     and that is not a parked / for-sale page or a job board.

Never raises. Tests replace `_fetch` and `verify._mx`.
"""
import html as _html
import re
import sys
from concurrent.futures import ThreadPoolExecutor

from . import contacts as C
from . import verify
from .extract import is_free_mail, is_not_company_domain, squash

SUFFIX_WORDS = {"technologies", "technology", "tech", "solutions", "solution", "software", "softwares", "systems",
                "system", "labs", "lab", "pvt", "ltd", "private", "limited", "india", "inc", "llp", "llc", "services",
                "service", "consulting", "consultancy", "global", "corp", "corporation", "company", "co", "group",
                "infotech", "technosoft", "enterprises", "international", "the", "and"}
LEGAL_WORDS = {"pvt", "ltd", "private", "limited", "india", "inc", "llp", "llc", "corp", "corporation", "company",
               "co", "the", "and"}
TLDS = (".com", ".in", ".co.in", ".io", ".ai", ".co", ".tech", ".net", ".org")
MAX_CANDIDATES = 12
FETCH_TIMEOUT = 4
FETCH_BYTES = 200_000
MAX_FETCH = 6
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/124.0.0.0 Safari/537.36")
PARKED_RE = re.compile(
    r"domain (?:name )?(?:is |may be )?for sale|buy this domain|this domain (?:is|has been|may be)|domain parking|"
    r"parked (?:free|domain)|is parked|sedoparking|hugedomains|afternic|dan\.com|godaddy\.com/domainsearch|"
    r"bodis\.com|parkingcrew|make an offer|inquire about this domain|domain expired|account suspended|"
    r"website is under construction|future home of|default web page|apache2 (?:ubuntu|debian) default|"
    r"welcome to nginx|index of /", re.I)


def _words(company):
    return [t for t in re.split(r'[^a-z0-9]+', (company or "").lower().replace("&", " and ")) if t]


def core_tokens(company):
    """The company's distinctive words: the name without legal / industry suffixes."""
    words = _words(re.sub(r'\(.*?\)', ' ', company or ""))
    core = [w for w in words if w not in SUFFIX_WORDS]
    return core or words[:1]


def candidate_domains(company):
    """Ordered, de-duplicated guesses (at most MAX_CANDIDATES). A name that already is a domain comes first."""
    out = []

    def add(d):
        if d and d not in out and re.match(r'^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)+$', d) and not is_free_mail(d) \
                and not is_not_company_domain(d):
            out.append(d)

    literal = re.search(r'\b([a-z0-9][a-z0-9-]{1,40}\.(?:com|in|co\.in|io|ai|co|tech|net|org|dev|app))\b', (company or "").lower())
    if literal:
        add(literal.group(1))
    words = _words(re.sub(r'\(.*?\)', ' ', re.sub(r'\.(?:com|in|io|ai|co|tech|net|org)\b', ' ', (company or "").lower())))
    core = [w for w in words if w not in SUFFIX_WORDS] or words[:1]
    joined, full, first = "".join(core), "".join(words), (core[0] if core else "")
    if len(joined) < 3:
        return out
    forms = [joined]
    if full != joined and len(full) <= 30:
        forms.append(full)
    hyphen = "-".join(core)
    for tld in (".com", ".in", ".io", ".ai", ".co.in"):
        for f in forms:
            add(f + tld)
    for tld in (".co", ".tech", ".net", ".org"):
        add(joined + tld)
    if len(core) > 1:
        add(hyphen + ".com")
        if len(first) >= 4:
            add(first + ".com")
            add(first + ".in")
    return out[:MAX_CANDIDATES]


def _fetch(domain):
    """-> (final host, html text up to 200 KB) or (None, ""). https first, then the www host."""
    import requests
    for url in (f"https://{domain}/", f"https://www.{domain}/", f"http://{domain}/"):
        try:
            with requests.get(url, timeout=(FETCH_TIMEOUT, FETCH_TIMEOUT), stream=True, allow_redirects=True,
                              headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9",
                                       "Accept": "text/html,application/xhtml+xml"}) as resp:
                if resp.status_code >= 400:
                    continue
                chunks, size = [], 0
                for chunk in resp.iter_content(16384):
                    chunks.append(chunk)
                    size += len(chunk)
                    if size >= FETCH_BYTES:
                        break
                raw = b"".join(chunks)[:FETCH_BYTES]
                declared = re.search(r'charset=([\w-]+)', resp.headers.get("Content-Type") or "", re.I)
                try:
                    text = raw.decode(declared.group(1) if declared else "utf-8", errors="ignore")
                except LookupError:
                    text = raw.decode("utf-8", errors="ignore")
                return C.host_of(resp.url), text
        except Exception:  # noqa: BLE001
            continue
    return None, ""


def page_facts(html):
    """-> (title, og:site_name, visible text) all lowercased."""
    html = html or ""
    title = re.search(r'<title[^>]*>(.*?)</title>', html, re.I | re.S)
    og = re.search(r'<meta[^>]+property=["\']og:site_name["\'][^>]*content=["\']([^"\']+)', html, re.I) or \
        re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]*property=["\']og:site_name["\']', html, re.I)
    body = re.sub(r'(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>', ' ', html)
    body = re.sub(r'(?s)<[^>]+>', ' ', body)
    clean = lambda x: re.sub(r'\s+', ' ', _html.unescape(x or '')).strip().lower()  # noqa: E731
    return clean(title.group(1) if title else ""), clean(og.group(1) if og else ""), clean(body)[:60000]


LABEL_EXTRAS = SUFFIX_WORDS | {"hq", "app", "online", "world", "careers", "digital", "ai", "io"}


def label_fits(domain, company):
    """
    True when the domain's main label IS the company name: the distinctive words joined ("codinova"), the
    whole name ("codinovatechnologies"), or the distinctive words plus one generic word ("expediagroup").
    "oneelevate" for "Nex Elevate" and "sandpiperabaco" for "Sandpiper" do not fit.
    """
    from .extract import domain_label
    label = domain_label(domain).replace("-", "")
    words = _words(re.sub(r'\(.*?\)', ' ', re.sub(r'\.(?:com|in|io|ai|co|tech|net|org)\b', ' ', (company or "").lower())))
    core = [w for w in words if w not in SUFFIX_WORDS] or words[:1]
    joined, full = "".join(core), "".join(words)
    no_legal = "".join(w for w in words if w not in LEGAL_WORDS)
    if len(label) < 3 or len(joined) < 3:
        return False
    if label in (joined, full, no_legal):
        return True
    return label.startswith(joined) and label[len(joined):] in LABEL_EXTRAS


def confirm(company, domain, final_host, html, exact=False):
    """-> evidence string when the page belongs to the company, else None.
    exact=True (for a domain whose label is not the company name): og:site_name or a segment of the title
    must BE the company name, not merely contain its distinctive word."""
    if not html:
        return None
    if final_host and (is_not_company_domain(final_host) or is_free_mail(final_host)):
        return None
    title, og, body = page_facts(html)
    if PARKED_RE.search(f"{title} {body[:3000]}"):
        return None
    core = core_tokens(company)
    joined = "".join(core)
    if len(joined) < 3:
        return None
    # a short distinctive part ("Acme" of "Acme Labs") is too common on its own: ask for "acme labs" as well
    words = _words(re.sub(r'\(.*?\)', ' ', company or ""))
    descriptive = [w for w in words if w in SUFFIX_WORDS and w not in LEGAL_WORDS]
    needle = joined if len(joined) >= 6 or not descriptive else "".join(w for w in words if w not in LEGAL_WORDS)

    def has(text):
        sq = squash(text)
        if needle != joined:
            return needle in sq
        tokens = set(re.split(r'[^a-z0-9]+', text))
        return joined in sq if len(core) == 1 or len(joined) >= 8 else all(t in tokens for t in core)

    if exact:
        names = {joined, "".join(words), "".join(w for w in words if w not in LEGAL_WORDS)}
        segments = [squash(x) for x in [og] + re.split(r'\s+[|\-–—:·]\s+', title)]
        if any(seg in names for seg in segments if seg):
            return f"homepage of {domain} is titled with the company's name ('{(og or title)[:50]}')"
        return None
    if has(og):
        return f"homepage of {domain} names the company (og:site_name '{og[:50]}')"
    if has(title):
        return f"homepage of {domain} names the company (title '{title[:60]}')"
    if len(body) >= 200 and has(body):
        # body-only: require the name more than once, or the full company name once
        full = re.sub(r'[^a-z0-9]+', ' ', (company or "").lower()).strip()
        if squash(body).count(needle) >= 2 or (full and full in re.sub(r'[^a-z0-9]+', ' ', body)):
            return f"homepage of {domain} mentions the company name in its text"
    return None


def _context_score(html, context):
    """How many of the job's own words (city, country, title words) the homepage shares. Tie-breaker only."""
    if not context:
        return 0
    _, _, body = page_facts(html)
    words = {w for w in re.split(r'[^a-z0-9]+', " ".join(str(c or "") for c in context).lower()) if len(w) >= 4}
    return sum(1 for w in words if w in body)


def resolve_all(company, exclude=(), context=()):
    """
    -> ([(domain, evidence)] best first, [MX-backed candidates whose homepage could not be read]).
    A confirmed domain is one with MX whose homepage names the company.
    """
    cands = [d for d in candidate_domains(company) if d not in set(exclude)]
    if not cands:
        return [], []
    try:
        with ThreadPoolExecutor(max_workers=min(8, len(cands))) as pool:
            mx = list(pool.map(verify.has_mx, cands))
        live = [d for d, ok in zip(cands, mx) if ok][:MAX_FETCH]
        if not live:
            return [], []
        with ThreadPoolExecutor(max_workers=len(live)) as pool:
            pages = list(pool.map(_safe_fetch, live))
    except Exception as e:  # noqa: BLE001
        print(f"[hr_finder] domain checks failed: {e}", file=sys.stderr)
        return [], []
    rows, unread = [], []
    for order, (domain, (final_host, html)) in enumerate(zip(live, pages)):
        if not html:
            unread.append(domain)
            continue
        try:
            why = confirm(company, domain, final_host, html)
        except Exception:  # noqa: BLE001
            why = None
        if why:
            rows.append((-_context_score(html, context), order, domain, why))
    rows.sort()
    return [(d, why) for _, _, d, why in rows], unread


def _safe_fetch(domain):
    try:
        return _fetch(domain)
    except Exception:  # noqa: BLE001
        return None, ""


def resolve(company, exclude=(), context=()):
    """
    -> (domain, evidence, rivals). `rivals` = other candidates that also matched or that have MX but could not be
    read; when it is not empty the answer is only tentative and the caller should try to confirm it elsewhere.
    (None, None, rivals) when nothing can be confirmed.
    """
    rows, unread = resolve_all(company, exclude, context)
    if not rows:
        return None, None, unread
    domain, why = rows[0]
    rivals = [d for d, _ in rows[1:]] + unread
    if rivals:
        why += f"; not certain: {len(rivals)} other candidate domain(s) exist ({', '.join(rivals[:3])})"
    return domain, why, rivals
