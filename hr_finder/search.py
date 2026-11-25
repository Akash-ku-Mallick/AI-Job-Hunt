"""Pass-3 web work: cached free search with engine rotation, public recruiter profiles, real company domain."""
import html as _html
import os
import re
import sys
import time
import urllib.parse
from datetime import timedelta

from . import apollo, contacts as C
from . import domains, store, verify
from .extract import clean_person_name, domain_looks_like_company, is_free_mail, is_not_company_domain, split_name

CACHE_DAYS = 30
LINKEDIN_IN_RE = re.compile(r'linkedin\.com/in/([A-Za-z0-9\-_%]+)', re.I)
UA = domains.UA
ENGINE_COOLDOWN = 30 * 60      # seconds an engine is skipped after it challenged / blocked us
MIN_INTERVAL = 1.0             # seconds between two requests to the same engine
FREE_ENGINES = ("duckduckgo", "bing")
MAX_TITLE = 80

_blocked_until = {}   # engine -> monotonic time
_last_call = {}       # engine -> monotonic time


class EngineBlocked(RuntimeError):
    """The engine answered with a bot challenge / rate limit instead of results."""


class Budget:
    """Per-run cap on outgoing web-search calls (cache hits are free)."""

    def __init__(self, free=None, tavily=None):
        self.left = {"free": int(os.environ.get("HR_FINDER_SEARCH_CALLS") or 6) if free is None else free,
                     "tavily": int(os.environ.get("HR_FINDER_TAVILY_CALLS") or 2) if tavily is None else tavily}
        self.used = {"duckduckgo": 0, "bing": 0, "tavily": 0}

    def take(self, engine):
        kind = "tavily" if engine == "tavily" else "free"
        if self.left[kind] <= 0:
            return False
        self.left[kind] -= 1
        self.used[engine] = self.used.get(engine, 0) + 1
        return True


def reset_engines():
    _blocked_until.clear()
    _last_call.clear()


def _polite(engine):
    wait = MIN_INTERVAL - (time.monotonic() - _last_call.get(engine, 0.0))
    if wait > 0:
        time.sleep(wait)
    _last_call[engine] = time.monotonic()


def _ddg(query, max_results=8):
    """
    DuckDuckGo HTML. From a flagged IP it answers HTTP 202 with an "anomaly" challenge page and no results
    (this is why the old code saw "nothing"): that is reported as EngineBlocked so the rotation moves on.
    """
    import requests
    from bs4 import BeautifulSoup
    _polite("duckduckgo")
    resp = requests.post("https://html.duckduckgo.com/html/", data={"q": query, "b": ""}, timeout=8,
                         headers={"User-Agent": UA, "Referer": "https://html.duckduckgo.com/",
                                  "Accept-Language": "en-US,en;q=0.9"})
    if resp.status_code == 202 or "anomaly" in resp.text[:20000] or resp.status_code in (403, 429):
        raise EngineBlocked(f"DuckDuckGo bot challenge (HTTP {resp.status_code})")
    if resp.status_code != 200:
        return []
    out = []
    for div in BeautifulSoup(resp.text, "html.parser").select("div.result, div.results_links"):
        link, snippet = div.select_one("a.result__a"), div.select_one(".result__snippet")
        if not link:
            continue
        href = link.get("href", "")
        if "uddg=" in href:
            href = urllib.parse.parse_qs(urllib.parse.urlparse(href).query).get("uddg", [href])[0]
        if href.startswith("//"):
            href = "https:" + href
        if href.startswith("http") and "duckduckgo.com/y.js" not in href:
            out.append({"title": link.get_text(" ", strip=True), "url": href,
                        "snippet": snippet.get_text(" ", strip=True) if snippet else ""})
        if len(out) >= max_results:
            break
    return out


def _bing(query, max_results=8):
    """Bing's RSS output: no key, no JavaScript. It ignores `site:` at times and can return unrelated
    filler for bot-like traffic, so callers must filter by relevance (web_search does)."""
    import requests
    _polite("bing")
    resp = requests.get("https://www.bing.com/search", params={"q": query, "format": "rss"}, timeout=8,
                        headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})
    if resp.status_code in (403, 429):
        raise EngineBlocked(f"Bing HTTP {resp.status_code}")
    if resp.status_code != 200:
        return []
    out = []
    for title, link, desc in re.findall(r'<item>\s*<title>(.*?)</title>\s*<link>(.*?)</link>\s*<description>(.*?)</description>',
                                        resp.text, re.S):
        clean = lambda x: _html.unescape(re.sub(r'<!\[CDATA\[(.*?)\]\]>', r'\1', x, flags=re.S)).strip()  # noqa: E731
        if clean(link).startswith("http"):
            out.append({"title": clean(title), "url": clean(link), "snippet": clean(desc)})
        if len(out) >= max_results:
            break
    return out


def _tavily(query, max_results=8):
    import tavily_search
    results, status = tavily_search.search_tavily(query, max_results=max_results)
    return results if status == "SUCCESS" and results else []


def _engine_fn(name):
    return {"duckduckgo": _ddg, "bing": _bing, "tavily": _tavily}[name]


def _relevant(results, must):
    """Keep results that mention at least one of the `must` tokens (title, url or snippet)."""
    if not must:
        return list(results or [])
    keep = []
    for r in results or []:
        blob = f"{r.get('title') or ''} {r.get('url') or ''} {r.get('snippet') or ''}".lower()
        if any(t in blob or t in re.sub(r'[^a-z0-9]', '', blob) for t in must):
            keep.append(r)
    return keep


def web_search(query, db=None, persist=True, max_results=8, budget=None, must=None, accept=None):
    """
    Free engines in rotation (DuckDuckGo, then Bing; an engine that challenged us is skipped for 30 minutes),
    Tavily last. Results are filtered for relevance (`must` tokens) and by `accept(results) -> bool`; an engine
    whose answer fails either check counts as empty. Results are reused for 30 days. -> (results, source).
    """
    if db is not None:
        try:
            hit = db[store.SEARCH_CACHE].find_one({"query": query})
            if hit and hit.get("createdAt") and C.utcnow() - hit["createdAt"] < timedelta(days=CACHE_DAYS):
                return hit.get("results") or [], "cache"
        except Exception:  # noqa: BLE001
            pass
    results, source = [], None
    now = time.monotonic()
    for engine in FREE_ENGINES + ("tavily",):
        if _blocked_until.get(engine, 0) > now:
            continue
        if budget is not None and not budget.take(engine):
            continue
        got = []
        try:
            got = _engine_fn(engine)(query, max_results) or []
        except EngineBlocked as e:
            _blocked_until[engine] = time.monotonic() + ENGINE_COOLDOWN
            print(f"[hr_finder] {e}; skipping this engine for {ENGINE_COOLDOWN // 60} min", file=sys.stderr)
        except Exception as e:  # noqa: BLE001
            print(f"[hr_finder] {engine} search failed: {type(e).__name__}: {str(e)[:120]}", file=sys.stderr)
        got = _relevant(got, must)
        if got and (accept is None or accept(got)):
            results, source = got, engine
            break
    if results and persist and db is not None:
        try:
            db[store.SEARCH_CACHE].update_one({"query": query}, {"$set": {"results": results, "source": source,
                                                                         "createdAt": C.utcnow()}}, upsert=True)
        except Exception:  # noqa: BLE001
            pass
    return results, source or "none"


def people_queries(company, city=""):
    base = f'site:linkedin.com/in "{company}" (recruiter OR "talent acquisition" OR HR)'
    return [f"{base} {city}".strip(), base] if city else [base]


def _clean_role(role):
    """A role is short and is not a sentence; anything else (taglines are kept, prose is not) -> ''.
    'Full Cycle of Recruitment || Talent Acquisition || ...' -> the first part that reads like a recruiting role."""
    segments = [x.strip(" -–—|·•") for x in re.split(r'\s*(?:\|\||\||•|·)\s*', role or "") if x.strip(" -–—|·•")]
    role = next((x for x in segments if C.role_evidence(x)), segments[0] if segments else "")
    role = re.sub(r'\s+', ' ', role).strip(" -–—|·")
    if not role or len(role) > MAX_TITLE or re.search(r'[.!?…](?:\s|$)|:\s|\b(?:we|our|i am|i\'m|you|your)\b', role, re.I):
        return ""
    return role


def _same_company(text, core):
    sq = re.sub(r'[^a-z0-9]', '', (text or "").lower())
    return bool(core) and all(t in sq for t in core)


def parse_people(results, company):
    """
    LinkedIn result titles: 'Name - Title - Company | LinkedIn' (also 'Name - Company' and 'Name - Title at Company').
    A person is kept only when the company's distinctive words are in the company segment of the title, in
    'Title at Company', or in the snippet's current-position text ('Experience: Company', 'at Company').
    Roles longer than 80 characters or written like a sentence are dropped (the person stays, without a role).
    """
    out, seen = [], set()
    core = domains.core_tokens(company)
    for r in results or []:
        url = r.get("url") or ""
        m = LINKEDIN_IN_RE.search(url)
        if not m:
            continue
        title = re.sub(r'\s*[|–-]\s*LinkedIn.*$', '', r.get("title") or "", flags=re.I).strip()
        parts = [p.strip() for p in re.split(r'\s+[-–—|]\s+', title) if p.strip()]
        if not parts:
            continue
        name = clean_person_name(re.sub(r'\(.*?\)|,.*$', '', parts[0]).strip())
        if len(name.split()) < 2:
            continue
        snippet = r.get("snippet") or ""
        role, company_seg = "", ""
        if len(parts) >= 3:
            role, company_seg = parts[1], " ".join(parts[2:])
        elif len(parts) == 2:
            at = re.match(r'^(.{2,80}?)\s+(?:at|@)\s+(.+)$', parts[1], re.I)
            if at:
                role, company_seg = at.group(1), at.group(2)
            else:
                company_seg = parts[1]  # "Name - Company"
        at = re.match(r'^(.{2,80}?)\s+(?:at|@)\s+(.+)$', role, re.I)
        role_company = at.group(2) if at else ""
        if at:
            role = at.group(1)
        position = " ".join(re.findall(r'(?:Experience|Current|Present|Headline|works? at|working at|@)\W{0,3}([^.·|\n]{0,60})', snippet, re.I))
        current = re.search(r'Current role:\s*(.{2,80}?)(?=\s+(?:Seniority|Location|Experience|Headline|LinkedIn)\b|\s*[\n·|]|$)', snippet)
        if not (_same_company(company_seg, core) or _same_company(role_company, core) or _same_company(position, core)):
            continue
        if current and C.role_evidence(current.group(1)):
            role = current.group(1)  # the profile's stated current role beats a headline
        if not role or _same_company(role, core):
            sn = re.search(r'((?:talent|recruit|hr\b|human resources|people)[^.,;:!?|·\n]{0,50})', snippet, re.I)
            role = sn.group(1).strip() if sn else ""
        role = _clean_role(role)
        link = "https://www.linkedin.com/in/" + m.group(1)
        if link in seen:
            continue
        seen.add(link)
        first, last = split_name(name)
        loc = re.search(r'Location:\s*([^·|.]+)', snippet)
        out.append({"name": name, "firstName": first, "lastName": last, "title": role, "linkedinUrl": link,
                    "location": loc.group(1).strip() if loc else "", "job_title": role})
    return out


def find_people(company, city, db=None, persist=True, budget=None):
    """-> (people, evidence). People are public LinkedIn profiles tied to the company (see parse_people)."""
    core = domains.core_tokens(company)
    for q in people_queries(company, city):
        results, source = web_search(q, db, persist, budget=budget, must=core,
                                     accept=lambda rs: bool(parse_people(rs, company)))
        people = parse_people(results, company)
        if people:
            return people, [f"public LinkedIn profiles via {source} search: {q}"]
    return [], []


def resolve_domain(company, norm, contact_docs, cd_doc, post, db=None, persist=True, info=None, budget=None,
                   context=(), allow_paid=False, apollo_persist=None):
    """
    The company's real mail domain, MX-checked. -> (domain, source) or (None, None).
    Order: cache; job post links / emails; contacts' addresses; the free derived resolver (name -> candidate
    domains -> MX -> homepage names the company); a web search for the official site; the Apollo organization
    lookup (it costs a credit, so it comes after the free steps); last, a stored bare `<name>.com` guess when it
    has MX. Job boards and directories are never accepted.
    `info` (dict) receives "evidence" (list), "sources" (list), "orgId", "employees".
    """
    info = info if info is not None else {}
    apollo_persist = persist if apollo_persist is None else apollo_persist
    ev, src = info.setdefault("evidence", []), info.setdefault("sources", [])
    tried = set()

    def ok(domain):
        if not domain or domain in tried or is_free_mail(domain) or is_not_company_domain(domain):
            return False
        tried.add(domain)
        return verify.has_mx(domain)

    domain, source, _ = C.fast_domain(company, norm, contact_docs, cd_doc, post)
    if domain and source == "cache":
        info["orgId"] = (cd_doc or {}).get("apolloOrgId")
        info["employees"] = (cd_doc or {}).get("employees")
        return domain, source
    guess = domain if source == "guess" else None
    if domain and source != "guess" and ok(domain):
        return domain, source

    # free, deterministic: candidate domains from the name, confirmed by MX + homepage
    src.append("derived_domain")
    derived, why, rivals = domains.resolve(company, context=context)
    if derived and not rivals:
        ev.append(why)
        return derived, "derived"

    src.append("web_search")
    core = domains.core_tokens(company)
    results, engine = web_search(f"{company} official website", db, persist, budget=budget, must=core)
    hosts = [C.host_of(r.get("url")) for r in results or []]
    hosts = [h for h in hosts if h and not is_not_company_domain(h)]
    checked = 0
    for h in sorted(dict.fromkeys(hosts), key=lambda h: (0 if domains.label_fits(h, company) else 1,
                                                         0 if domain_looks_like_company(h, company) else 1))[:4]:
        if not domain_looks_like_company(h, company):
            break  # an unrelated site is worse than no domain
        if h == derived or (domains.label_fits(h, company) and ok(h)):
            ev.append(f"official site {h} found by {engine} search")
            return h, "search"
        if h in tried or checked >= 2:
            continue
        # the name is only PART of this domain ("oneelevate" for "Nex Elevate"): the homepage has to carry the name
        checked += 1
        final_host, page = domains._safe_fetch(h)
        why_page = domains.confirm(company, h, final_host, page, exact=True)
        place = [c for c in list(context)[:1] if c]  # the job's location, when known, must appear on that page
        if why_page and (not place or domains._context_score(page, place) > 0) and ok(h):
            ev.append(f"official site {h} found by {engine} search; {why_page}")
            return h, "search"
    if derived:  # the search could not settle it: keep the homepage-confirmed candidate, flagged as uncertain
        ev.append(why)
        return derived, "derived"

    # Apollo organization lookup by name. It costs a credit (the people search and the web search do not), so
    # it runs only after the free steps failed; capped per day; skipped without a key or when read-only.
    if apollo.enabled(apollo_persist, allow_paid) and not apollo.unavailable_reason(db):
        src.append("apollo")
        org = apollo.resolve_company(db, company, persist=apollo_persist, allow_paid=allow_paid)
        if org and org.get("domain") and ok(org["domain"]):
            info["orgId"], info["employees"] = org.get("orgId"), org.get("employees")
            ev.append(f"Apollo organization '{org.get('name')}' has primary domain {org['domain']}")
            return org["domain"], "apollo"
    if guess and ok(guess):
        return guess, "guess"
    return None, None
