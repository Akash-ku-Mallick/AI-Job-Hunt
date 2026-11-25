import os
import json
import re
import time
import shutil
import subprocess
import urllib.parse
import urllib.request
from datetime import datetime
from bs4 import BeautifulSoup
from .base import BaseScraperProvider, ScraperError
from .dates import to_iso_date
from .utils import run_cmd, collapse_repeated_phrase, target_settings, antibot_pause, is_unattended, pause_max_seconds, BROWSER_CMD_TIMEOUT

DEFAULT_INDEED_GRAPHQL_KEY = "4478d7e8947a5d00ef519267aceb40da79a62388a57366b00e5a0c090533c6fd"
DEFAULT_GRAPHQL_URL = "https://apis.indeed.com/graphql"
_graphql_failure_logged = False

def get_indeed_graphql_key(page_key=None):
    """INDEED_GRAPHQL_KEY env var, else the key embedded in the search page, else the built-in default."""
    return os.environ.get("INDEED_GRAPHQL_KEY") or page_key or DEFAULT_INDEED_GRAPHQL_KEY

def get_browser_act_path():
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path and (os.path.exists(env_path) or shutil.which(env_path)):
        return env_path
    path_in_sys = shutil.which("browser-act") or shutil.which("browser-act.exe")
    if path_in_sys:
        return path_in_sys
    home = os.path.expanduser("~")
    for p in [
        os.path.join(home, ".local", "bin", "browser-act.exe"),
        os.path.join(home, ".local", "bin", "browser-act"),
        os.path.join(home, "AppData", "Roaming", "npm", "browser-act.cmd"),
        os.path.join(home, "AppData", "Roaming", "npm", "browser-act.exe")
    ]:
        if os.path.exists(p):
            return p
    return "browser-act"

_PLACEHOLDER_COMPANIES = {"", "company", "unknown", "unknown company", "target company", "n/a", "na", "none", "null"}

def clean_company_name(value):
    """Returns a trimmed company name, or None when the value is empty or a placeholder."""
    if not isinstance(value, str):
        return None
    name = " ".join(value.split())
    if name.lower() in _PLACEHOLDER_COMPANIES:
        return None
    return name

def company_from_mosaic_item(item):
    """Reads the company name from a Mosaic job card JSON item, trying each known field."""
    employer = item.get("employer") if isinstance(item.get("employer"), dict) else {}
    for value in (
        item.get("company"),
        item.get("companyName"),
        item.get("sourceEmployerName"),
        employer.get("name"),
        item.get("truncatedCompany"),
    ):
        name = clean_company_name(value)
        if name:
            return name
    return None

def company_from_html(node):
    """Reads the company name from a search-result card or a viewjob page, across Indeed's layouts."""
    for attrs in (
        {"data-testid": "company-name"},
        {"data-testid": "vj-company-name"},
        {"data-company-name": True},
        {"class": re.compile(r"companyName|inlineHeader-companyName")},
    ):
        elem = node.find(attrs=attrs)
        if elem:
            name = clean_company_name(elem.get_text(" ", strip=True))
            if name:
                return name
    cmp_link = node.find("a", href=re.compile(r"/cmp/"))
    if cmp_link:
        return clean_company_name(cmp_link.get_text(" ", strip=True))
    return None

def fetch_indeed_job_details(job_keys, api_key=None, graphql_url=None):
    """
    Batches job keys to Indeed's GraphQL endpoint to retrieve the complete, original job description
    and the employer name. Returns {job_key: {"description": str, "company": str | None, "date_published": epoch ms | None}}.
    """
    if not job_keys:
        return {}

    global _graphql_failure_logged
    api_key = get_indeed_graphql_key(api_key)
    graphql_url = graphql_url or DEFAULT_GRAPHQL_URL

    headers = {
        "content-type": "application/json",
        "indeed-api-key": api_key,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Origin": "https://in.indeed.com",
        "Referer": "https://in.indeed.com/"
    }

    query = """
    query GetJobDescriptions($input: JobDataInput!) {
      jobData(input: $input) {
        results {
          job {
            key
            sourceEmployerName
            datePublished
            employer {
              name
            }
            description {
              text
            }
          }
        }
      }
    }
    """

    details = {}
    chunk_size = 20
    batches = failed_batches = 0
    for i in range(0, len(job_keys), chunk_size):
        chunk = job_keys[i:i + chunk_size]
        batches += 1
        payload = {
            "query": query,
            "variables": {
                "input": {
                    "jobKeys": chunk
                }
            }
        }
        try:
            req = urllib.request.Request(
                graphql_url,
                data=json.dumps(payload).encode('utf-8'),
                headers=headers
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode('utf-8'))
                results = (data.get("data") or {}).get("jobData", {}).get("results", [])
                for r in results:
                    job = r.get("job") or {}
                    jk = job.get("key")
                    if not jk:
                        continue
                    txt = (job.get("description") or {}).get("text") or ""
                    company = clean_company_name(job.get("sourceEmployerName")) or clean_company_name((job.get("employer") or {}).get("name"))
                    details[jk] = {"description": txt.strip(), "company": company, "date_published": job.get("datePublished")}
        except Exception as e:
            failed_batches += 1
            print(f"[Indeed Provider] GraphQL batch JD fetch notice: {e}")

    if batches and failed_batches == batches and not _graphql_failure_logged:
        _graphql_failure_logged = True
        print("[Indeed Provider] WARNING: every Indeed GraphQL batch failed; full descriptions and employer names are "
              "unavailable. If this persists, set INDEED_GRAPHQL_KEY to a current key.")

    return details

def fetch_full_job_descriptions(job_keys, api_key=None, graphql_url=None):
    """
    Batches job keys to Indeed's GraphQL endpoint to retrieve complete, original job descriptions.
    """
    details = fetch_indeed_job_details(job_keys, api_key=api_key, graphql_url=graphql_url)
    return {jk: d["description"] for jk, d in details.items() if d["description"]}

def fetch_single_indeed_jd(job_key, api_key=None, graphql_url=None):
    """
    Retrieves full job description text for a single Indeed job key via GraphQL.
    """
    res = fetch_full_job_descriptions([job_key], api_key=api_key, graphql_url=graphql_url)
    return res.get(job_key, "")

def fetch_single_indeed_company(job_key, api_key=None, graphql_url=None):
    """
    Retrieves the employer name for a single Indeed job key via GraphQL, or None if unknown.
    """
    res = fetch_indeed_job_details([job_key], api_key=api_key, graphql_url=graphql_url)
    return (res.get(job_key) or {}).get("company")

def with_english_locale(url):
    """Adds hl=en so Indeed serves English cards; the browser profile may otherwise get Hindi (e.g. salary "प्रति महीना")."""
    parsed = urllib.parse.urlparse(url)
    params = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
    if any(k == "hl" for k, _ in params):
        return url
    params.append(("hl", "en"))
    return urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(params, quote_via=urllib.parse.quote)))

def _position_line(job):
    return f"{job['Title']} at {job['Company']}" if job.get("Company") else job["Title"]

MAX_SEARCH_PAGES = 5
RESULTS_PER_PAGE = 10

_JUST_A_MOMENT_TITLE = re.compile(r"<title>\s*just a moment", re.IGNORECASE)
_CHALLENGE_MARKERS = ("cf-challenge", "challenge-platform", "hcaptcha", "verify you are human")

def is_challenge_page(html_content):
    """
    True when Indeed served an anti-bot challenge instead of results. Cloudflare's bot-management script
    (".../cdn-cgi/challenge-platform/...") is also injected into normal pages, so markers only count when
    the page has no job results.
    """
    if not (html_content or "").strip():
        return False  # an empty page is a browser/network failure, not a CAPTCHA
    if _JUST_A_MOMENT_TITLE.search(html_content):
        return True
    lower = html_content.lower()
    has_results = "mosaic-provider-jobcards" in lower or "job_seen_beacon" in lower or "resultcontent" in lower
    return not has_results and any(marker in lower for marker in _CHALLENGE_MARKERS)

SIGN_IN_WALL = "__indeed_sign_in_wall__"

def is_sign_in_wall(html_content):
    """Logged-out sessions get "To see more than one page of jobs, create an account or sign in" on page 2+."""
    lower = (html_content or "").lower()
    return "see more than one page of jobs" in lower and "job_seen_beacon" not in lower

def with_query_param(url, key, value):
    parsed = urllib.parse.urlparse(url)
    params = [(k, v) for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True) if k != key]
    params.append((key, value))
    return urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(params, quote_via=urllib.parse.quote)))

def with_start_offset(url, start):
    """Sets Indeed's pagination offset (&start=10, 20, ...); start=0 removes it."""
    parsed = urllib.parse.urlparse(url)
    params = [(k, v) for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True) if k != "start"]
    if start:
        params.append(("start", str(start)))
    return urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(params, quote_via=urllib.parse.quote)))

def title_from_card(card):
    """Reads the visible job title from a search-result card (span[title] / a.jcs-JobTitle > span)."""
    for elem in (
        card.find('span', attrs={'title': True}, id=re.compile(r'^jobTitle')),
        card.select_one('a.jcs-JobTitle > span'),
        card.select_one('h2.jobTitle a span'),
    ):
        if elem:
            text = elem.get('title') or elem.get_text(" ", strip=True)
            if text:
                return collapse_repeated_phrase(text)
    title_elem = card.find(['h2', 'span'], class_=re.compile(r'jobTitle')) or card.find('a', class_=re.compile(r'jcs-JobTitle'))
    if not title_elem:
        return ""
    copy = BeautifulSoup(str(title_elem), 'html.parser')
    for hidden in copy.find_all(class_=re.compile(r'visually-hidden|screen-reader|label')):
        hidden.decompose()
    return collapse_repeated_phrase(copy.get_text(" ", strip=True))

_LOCATION_SPLIT = re.compile(r"\s*(?:,|;|\s/\s)\s*")

def split_locations(value):
    """'Mohali, Gurugram; Noida / Pune' -> ['Mohali', 'Gurugram', 'Noida', 'Pune'] (trimmed, case-insensitive dedupe)."""
    out, seen = [], set()
    for part in _LOCATION_SPLIT.split(value or ""):
        part = part.strip()
        if part and part.lower() not in seen:
            seen.add(part.lower())
            out.append(part)
    return out

DEFAULT_INDEED_COUNTRIES = [
    {"code": "in", "name": "India", "domain": "in.indeed.com", "enabled": True},
    {"code": "ae", "name": "United Arab Emirates", "domain": "ae.indeed.com", "enabled": True},
    {"code": "uk", "name": "United Kingdom", "domain": "uk.indeed.com", "enabled": True},
    {"code": "us", "name": "United States", "domain": "www.indeed.com", "enabled": True},
    {"code": "ca", "name": "Canada", "domain": "ca.indeed.com", "enabled": True},
    {"code": "de", "name": "Germany", "domain": "de.indeed.com", "enabled": False},
    {"code": "sg", "name": "Singapore", "domain": "sg.indeed.com", "enabled": False},
    {"code": "au", "name": "Australia", "domain": "au.indeed.com", "enabled": False},
]

def indeed_targets(config):
    """
    Search targets for an Indeed run: config["searches"] when present, else one target per location in the
    top-level role/location (Indeed takes a single location per search). Blank fields inherit the top-level
    values. Duplicate (role, location, domain) tuples are dropped.

    If config["multiCountry"]["enabled"] is True, searches expand across enabled countries (unless
    a target explicitly specifies its own domain).
    """
    base = {k: config.get(k) for k in ("role", "location", "workMode", "salaryMin", "salaryCurrency",
                                       "salaryPeriod", "customInstructions", "llmModel", "minScore",
                                       "domain", "country", "countryName", "autoRemoteLocation")}
    searches = [s for s in (config.get("searches") or []) if isinstance(s, dict)]
    raw = []
    if searches:
        for s in searches:
            t = dict(base)
            t.update({k: v for k, v in s.items() if v not in (None, "")})
            raw.append(t)
    else:
        raw.append(dict(base))

    mc_cfg = config.get("multiCountry") or {}
    mc_enabled = bool(mc_cfg.get("enabled"))
    active_countries = []
    if mc_enabled:
        countries = mc_cfg.get("countries") or DEFAULT_INDEED_COUNTRIES
        active_countries = [c for c in countries if isinstance(c, dict) and c.get("enabled")]
        if not active_countries:
            active_countries = [DEFAULT_INDEED_COUNTRIES[0]]

    targets, seen = [], set()
    for t in raw:
        role = (t.get("role") or "").strip() or "Frontend Engineer"
        loc_val = t.get("location")
        work_mode = (t.get("workMode") or config.get("workMode") or "").strip().lower()
        auto_remote = t.get("autoRemoteLocation")
        if auto_remote is None:
            auto_remote = config.get("autoRemoteLocation", True)

        if loc_val is not None and loc_val.strip() == "":
            if auto_remote and work_mode == "remote":
                locs = ["Remote"]
            else:
                locs = [""]
        else:
            locs = split_locations(loc_val or "")
            if not locs:
                locs = ["Remote"] if (auto_remote and work_mode == "remote") else ["Remote"]

        for loc in locs:
            if mc_enabled and not t.get("domain"):
                for country in active_countries:
                    domain = country.get("domain", "in.indeed.com")
                    country_code = country.get("code", "in")
                    country_name = country.get("name", "")
                    key = (role.lower(), loc.lower(), domain.lower())
                    if key in seen:
                        continue
                    seen.add(key)
                    targets.append({
                        **t,
                        "role": role,
                        "location": loc,
                        "domain": domain,
                        "country": country_code,
                        "countryName": country_name,
                    })
            else:
                domain = t.get("domain") or "in.indeed.com"
                country_code = t.get("country") or "in"
                country_name = t.get("countryName") or ""
                key = (role.lower(), loc.lower(), domain.lower())
                if key in seen:
                    continue
                seen.add(key)
                targets.append({
                    **t,
                    "role": role,
                    "location": loc,
                    "domain": domain,
                    "country": country_code,
                    "countryName": country_name,
                })
    return targets

class IndeedProvider(BaseScraperProvider):
    provider_id = "indeed"
    name = "Indeed Jobs"
    description = "Stealth extraction of job postings from Indeed with full description & canonical link resolution"

    SESSION_ID = "indeed-session"
    BLANK_URL = "https://example.com"

    @staticmethod
    def _min_page_gap():
        """Minimum seconds between two Indeed page loads (env INDEED_PAGE_GAP_SECONDS, default 3)."""
        try:
            return max(3.0, float(os.environ.get("INDEED_PAGE_GAP_SECONDS", "3")))
        except ValueError:
            return 3.0

    def _throttle(self):
        wait = self._min_page_gap() - (time.time() - getattr(self, "_last_load", 0.0))
        if wait > 0:
            time.sleep(wait)
        self._last_load = time.time()

    def _cmd(self, args, timeout=BROWSER_CMD_TIMEOUT):
        return run_cmd([self._browser_act_path] + args, timeout=timeout, label="Indeed Provider")

    @staticmethod
    def _out(res):
        return ((res.stdout or "") + " " + (res.stderr or "")).strip()

    def _open_session(self):
        """Opens a browser-act session on the existing browser (light page first). True on success."""
        res = self._cmd(["browser", "list"], timeout=30)
        m = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout or "")
        if not m:
            print("[Indeed Provider] No browser-act browser found; using stealth-extract.")
            return False
        self._cmd(["session", "close", self.SESSION_ID], timeout=30)  # drop a stale session
        res = self._cmd(["browser", "open", m.group(1), self.BLANK_URL, "--session", self.SESSION_ID, "--headed"])
        if res.returncode != 0:
            print(f"[Indeed Provider] Could not open a browser session ({self._out(res)[:200]}); using stealth-extract.")
            return False
        self._session_open = True
        return True

    def _close_session(self):
        if getattr(self, "_session_open", False):
            self._cmd(["session", "close", self.SESSION_ID], timeout=30)
            self._session_open = False

    def _extract_html(self, browser_act_path, url):
        """Rendered HTML of url ('' on failure), via the browser session, with stealth-extract as fallback."""
        self._browser_act_path = browser_act_path
        self._throttle()
        if getattr(self, "_session_open", False):
            res = self._cmd(["--session", self.SESSION_ID, "navigate", url])
            if res.returncode != 0:
                out = self._out(res)
                if "230301" in out or "no active session" in out.lower():
                    print("[Indeed Provider] Browser session lost; using stealth-extract.")
                    self._session_open = False
                elif "210222" in out:
                    print("[Indeed Provider] Navigation is slow (Error 210222); waiting for the page to finish loading...")
                else:
                    print(f"[Indeed Provider] Warning: navigate returned {res.returncode}: {out[:200]}")
            if getattr(self, "_session_open", False):
                self._cmd(["--session", self.SESSION_ID, "wait", "stable", "--timeout", "30000"], timeout=60)
                res = self._cmd(["--session", self.SESSION_ID, "get", "html"])
                return res.stdout or ""
        res = self._cmd(["stealth-extract", url, "--content-type", "html"])
        if not (res.stdout or "").strip() and (res.stderr or "").strip():
            print(f"[Indeed Provider] stealth-extract failed: {res.stderr.strip()[:250]}")
        return res.stdout or ""

    def _fetch_page(self, browser_act_path, url, allow_pause=True):
        """
        Fetches one search page, pausing for a manual CAPTCHA solve if a real challenge page is served
        (first page only). Raises ScraperError when the first page comes back empty (browser failure).
        Returns None when the page is unusable (challenge not solved, or a later page was blocked/empty).
        Returns SIGN_IN_WALL when Indeed asks to sign in to see more pages.
        """
        html_content = self._extract_html(browser_act_path, url)
        if len((html_content or "").strip()) < 500 and not is_challenge_page(html_content):
            if allow_pause:
                raise ScraperError("indeed", "the search page came back empty (browser/network failure, not a CAPTCHA).")
            print("[Indeed Provider] Later results page came back empty; stopping pagination.")
            return None
        if is_sign_in_wall(html_content):
            return SIGN_IN_WALL
        if not is_challenge_page(html_content):
            return html_content
        if not allow_pause:
            print("[Indeed Provider] Later results page was blocked; stopping pagination.")
            return None

        if is_unattended():
            antibot_pause("Indeed")  # logs "[Indeed] CAPTCHA/anti-bot page; skipped (unattended run)"
            return None
        print("    -> [ACTION REQUIRED] Anti-bot/CAPTCHA detected on Indeed.")
        print("    -> To resolve manually, please open a new terminal and run:")
        print(f"    -> {browser_act_path} browser open")
        print("    -> Navigate to Indeed and solve the CAPTCHA, then click 'Resume Pipeline' on the dashboard.")
        if not antibot_pause("Indeed", label="Indeed Provider"):
            print(f"[Indeed Provider] CAPTCHA not resolved within {pause_max_seconds()}s; skipping Indeed for this run.")
            return None

        print("    -> Retrying extraction...")
        html_content = self._extract_html(browser_act_path, url)
        if is_challenge_page(html_content) or not (html_content or "").strip():
            print("[Indeed Provider] Still blocked by an anti-bot challenge after resume; skipping Indeed for this run.")
            return None
        return html_content

    def _parse_mosaic(self, html_content, location, seen_keys, is_blacklisted, limit, domain="in.indeed.com"):
        """Returns (jobs, api_key, graphql_url) from the page's mosaic JSON, or None when absent."""
        m = re.search(r'window\.mosaic\.providerData\["mosaic-provider-jobcards"\]\s*=\s*({.*?});', html_content, re.DOTALL)
        if not m:
            return None
        try:
            mosaic_data = json.loads(m.group(1))
        except Exception as e:
            print(f"[Indeed Provider] Error processing mosaic JSON: {e}")
            return None
        api_key = mosaic_data.get("oneGraphApiKey")
        graphql_url = mosaic_data.get("oneGraphUrl")
        results = mosaic_data.get("metaData", {}).get("mosaicProviderJobCardsModel", {}).get("results", [])

        jobs = []
        for item in results:
            if len(jobs) >= limit:
                break
            try:
                jk = item.get("jobkey")
                if not jk or jk in seen_keys:
                    continue
                title = collapse_repeated_phrase(item.get("displayTitle") or item.get("title") or "")
                if not title:
                    continue
                company = company_from_mosaic_item(item)
                if is_blacklisted(company):
                    print(f"  -> [Blacklisted] Skipping job '{title}' at '{company}'")
                    continue
                seen_keys.add(jk)

                salary_text = ""
                if item.get("salarySnippet") and item["salarySnippet"].get("text"):
                    salary_text = item["salarySnippet"]["text"]
                elif item.get("extractedSalary"):
                    es = item["extractedSalary"]
                    min_s, max_s = es.get("min"), es.get("max")
                    stype = (es.get("type") or "YEARLY").lower()
                    if min_s and max_s:
                        salary_text = f"{min_s} - {max_s} ({stype})"
                    elif min_s:
                        salary_text = f"From {min_s} ({stype})"

                date_raw = item.get("formattedRelativeTime") or ""
                job_types = []
                for tax in item.get("taxonomyAttributes", []):
                    for attr in tax.get("attributes", []):
                        if attr.get("label"):
                            job_types.append(attr["label"])

                jobs.append({
                    "JobId": jk,
                    "Title": title,
                    "Company": company,
                    "Location": item.get("formattedLocation") or location,
                    "ContactEmail": "",
                    "ReferenceURL": f"https://{domain}/viewjob?jk={jk}",
                    "Salary": salary_text,
                    "DatePosted": to_iso_date(item.get("pubDate") or date_raw),
                    "DatePostedRaw": date_raw,
                    "Source": "indeed",
                    "_skills": item.get("jobSeekerMatchSummaryModel", {}).get("sortedMatchingEntityDisplayText", []),
                    "_reqs": [r.get("label") for r in item.get("jobCardRequirementsModel", {}).get("jobOnlyRequirements", []) if r.get("label")],
                    "_types": job_types,
                })
            except Exception as e:
                print(f"[Indeed Provider] Skipping malformed mosaic card: {e}")
        return jobs, api_key, graphql_url

    def _parse_dom(self, html_content, location, seen_keys, is_blacklisted, limit, id_offset, domain="in.indeed.com"):
        soup = BeautifulSoup(html_content, 'html.parser')
        job_cards = soup.find_all('div', class_=re.compile(r'job_seen_beacon|tapItem'))
        if not job_cards:
            job_cards = soup.find_all('td', class_=re.compile(r'resultContent'))
        print(f"[Indeed Provider] Mosaic not found; fallback to DOM parsing {len(job_cards)} job cards...")

        jobs = []
        for card in job_cards:
            if len(jobs) >= limit:
                break
            try:
                title = title_from_card(card)
                if not title:
                    continue
                company = company_from_html(card)
                if is_blacklisted(company):
                    print(f"  -> [Blacklisted] Skipping job '{title}' at '{company}'")
                    continue

                location_elem = card.find('div', class_=re.compile(r'companyLocation')) or card.find('div', {'data-testid': 'text-location'})
                job_loc = location_elem.get_text(strip=True) if location_elem else location

                # Extract authoritative jobkey, avoiding /cmp/ or tracking links
                job_id = None
                for a_tag in card.find_all('a', href=True):
                    if a_tag.get('data-jk'):
                        job_id = a_tag['data-jk']
                        break
                    m_jk = re.search(r'jk=([a-zA-Z0-9]+)', a_tag['href'])
                    if m_jk:
                        job_id = m_jk.group(1)
                        break
                if not job_id and card.get('data-jk'):
                    job_id = card.get('data-jk')

                if job_id:
                    ref_url = f"https://{domain}/viewjob?jk={job_id}"
                else:
                    job_id = f"indeed_{id_offset + len(jobs) + 1}"
                    title_link = card.find('a', class_=re.compile(r'jcs-JobTitle')) or card.find('a', href=re.compile(r'/rc/clk|/viewjob'))
                    if title_link and title_link.get('href'):
                        h = title_link['href']
                        ref_url = (f"https://{domain}" + h) if h.startswith('/') else h
                    else:
                        ref_url = f"https://{domain}"

                if job_id in seen_keys:
                    continue
                seen_keys.add(job_id)

                salary_elem = card.find(class_=re.compile(r'salary-snippet|attribute_snippet'))
                salary_text = salary_elem.get_text(strip=True) if salary_elem else ""

                date_elem = card.find(class_=re.compile(r'date|myJobsState'))
                date_raw = date_elem.get_text(" ", strip=True) if date_elem else ""

                card_copy = BeautifulSoup(str(card), 'html.parser')
                for s in card_copy.find_all(['style', 'script']):
                    s.decompose()
                snippet_elem = card_copy.find(class_=re.compile(r'underShelfFooter|jobCardShelfContainer|job-snippet'))
                snippet = snippet_elem.get_text(separator=' ', strip=True) if snippet_elem else ""

                jobs.append({
                    "JobId": job_id,
                    "Title": title,
                    "Company": company,
                    "Location": job_loc,
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Salary": salary_text,
                    "DatePosted": to_iso_date(date_raw),
                    "DatePostedRaw": date_raw,
                    "Source": "indeed",
                    "_snippet": snippet,
                })
            except Exception:
                continue
        return jobs

    def _search_url(self, config, target):
        domain = target.get("domain") or "in.indeed.com"
        fromage = config.get("fromage", "1")
        radius = config.get("radius", "50")
        loc_str = (target.get("location") or "").strip()
        auto_remote = target.get("autoRemoteLocation")
        if auto_remote is None:
            auto_remote = config.get("autoRemoteLocation", True)
        work_mode = (target.get("workMode") or config.get("workMode") or "").strip().lower()
        if not loc_str and auto_remote and work_mode == "remote":
            loc_str = "Remote"
        q = urllib.parse.quote(target.get("role") or "")
        url = f"https://{domain}/jobs?q={q}"
        if loc_str:
            url += f"&l={urllib.parse.quote(loc_str)}"
        url += f"&fromage={fromage}&radius={radius}&from=searchOnDesktopSerp"
        return with_english_locale(url)

    def scrape(self, config: dict, max_jobs: int = 25) -> list:
        if config.get("maxJobs"):
            try:
                max_jobs = int(config["maxJobs"])
            except (ValueError, TypeError):
                pass
        targets = indeed_targets(config)
        if config.get("customUrl"):
            # a custom URL replaces the first search; other targets still run from their role/location
            targets[0] = {**targets[0], "_custom_url": config.get("customUrl")}
        print(f"[Indeed Provider] {len(targets)} search target(s): "
              + "; ".join(f"{t['role']} @ {t['location']}" for t in targets))

        blacklisted_set = set()
        normalize = None
        try:
            from mongo_client import get_db, normalize_company_name
            normalize = normalize_company_name
            db = get_db()
            if db is not None:
                blacklisted_docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                blacklisted_set = {doc["normalized_company"] for doc in blacklisted_docs if "normalized_company" in doc}
        except Exception:
            pass

        def is_blacklisted(company):
            if not company or not normalize or not blacklisted_set:
                return False
            try:
                return normalize(company) in blacklisted_set
            except Exception:
                return False

        browser_act_path = get_browser_act_path()
        if not browser_act_path or not (os.path.exists(browser_act_path) or shutil.which(browser_act_path)):
            raise ScraperError("indeed", f"browser-act CLI not found at '{browser_act_path}'.")
        self._browser_act_path = browser_act_path
        self._session_open = False
        self._last_load = 0.0
        self._open_session()
        try:
            return self._scrape_targets(config, targets, max_jobs, is_blacklisted, browser_act_path)
        finally:
            self._close_session()

    def _scrape_targets(self, config, targets, max_jobs, is_blacklisted, browser_act_path):
        raw_jobs, seen_keys = [], set()
        api_key = graphql_url = None
        pages_total = 0
        errors = []
        for idx, target in enumerate(targets):
            remaining = max_jobs - len(raw_jobs)
            if remaining <= 0:
                break
            # split what is left evenly over the targets still to run, so the first one cannot use it all
            budget = max(1, -(-remaining // (len(targets) - idx)))
            url = target.get("_custom_url") or self._search_url(config, target)
            target_domain = target.get("domain") or "in.indeed.com"
            country_label = f" [{target.get('countryName') or target_domain}]" if (target.get("countryName") or target.get("domain")) else ""
            print(f"\n[Indeed Provider] >>> [Target {idx + 1}/{len(targets)}] Role: '{target['role']}' | Location: '{target['location']}'{country_label} (up to {budget} jobs)")
            print(f"[Indeed Provider] Search URL: {url}")
            settings = target_settings(target)
            try:
                try:
                    jobs, k, g, pages = self._collect_pages(url, target["location"], budget, is_blacklisted,
                                                            browser_act_path, seen_keys, domain=target_domain)
                except TypeError:
                    jobs, k, g, pages = self._collect_pages(url, target["location"], budget, is_blacklisted,
                                                            browser_act_path, seen_keys)
            except ScraperError as err:
                print(f"[Indeed Provider] ERROR for '{target['location']}': {err.message}", flush=True)
                errors.append((target["location"], err.message))
                continue
            api_key, graphql_url = api_key or k, graphql_url or g
            pages_total += pages
            for j in jobs:
                j["_target"] = settings
            raw_jobs.extend(jobs)
        self.last_pages_fetched = pages_total
        if errors and not raw_jobs:
            raise ScraperError("indeed", "; ".join(f"'{loc}': {msg}" for loc, msg in errors))
        return self._finalize_jobs(raw_jobs, api_key, graphql_url, pages_total)

    def _collect_pages(self, url, location, max_jobs, is_blacklisted, browser_act_path, seen_keys, domain="in.indeed.com"):
        """Pages of one search -> (raw_jobs, api_key, graphql_url, pages_fetched); job keys are deduped via seen_keys."""
        raw_jobs = []
        api_key = None
        graphql_url = None
        pages_fetched = 0

        # Pages: start=0, 10, 20, ... until max_jobs, a page with no new job keys, or MAX_SEARCH_PAGES.
        # Logged-out sessions hit a sign-in wall on page 2+; then the date-sorted first page is tried once,
        # since it surfaces a partly different set of jobs.
        queue = [with_start_offset(url, 0)]
        next_offset = RESULTS_PER_PAGE
        sort_fallback_used = False
        attempts = 0
        while queue and attempts < MAX_SEARCH_PAGES and len(raw_jobs) < max_jobs:
            page_url = queue.pop(0)
            attempts += 1
            if attempts > 1:
                time.sleep(2)
                print(f"[Indeed Provider] Fetching results page {attempts}: {page_url}")
            html_content = self._fetch_page(browser_act_path, page_url, allow_pause=(pages_fetched == 0))
            if html_content is None:
                break
            if html_content == SIGN_IN_WALL:
                print("[Indeed Provider] Indeed requires sign-in to show more than one page of results.")
                if not sort_fallback_used and "sort=date" not in url:
                    sort_fallback_used = True
                    queue = [with_query_param(url, "sort", "date")]
                    print("[Indeed Provider] Trying the date-sorted results page for additional jobs.")
                continue
            pages_fetched += 1

            remaining = max_jobs - len(raw_jobs)
            parsed = self._parse_mosaic(html_content, location, seen_keys, is_blacklisted, remaining, domain=domain)
            if parsed is not None and parsed[0]:
                page_jobs, page_key, page_graphql = parsed
                api_key = api_key or page_key
                graphql_url = graphql_url or page_graphql
                print(f"[Indeed Provider] Page {attempts}: extracted {len(page_jobs)} new structured jobs from mosaic.")
            else:
                page_jobs = self._parse_dom(html_content, location, seen_keys, is_blacklisted, remaining, len(seen_keys), domain=domain)
                print(f"[Indeed Provider] Page {attempts}: extracted {len(page_jobs)} new jobs from DOM.")

            if not page_jobs:
                break
            raw_jobs.extend(page_jobs)
            if not queue and not sort_fallback_used:
                queue.append(with_start_offset(url, next_offset))
                next_offset += RESULTS_PER_PAGE

        return raw_jobs, api_key, graphql_url, pages_fetched

    def _finalize_jobs(self, raw_jobs, api_key, graphql_url, pages_fetched):
        """Fetches full descriptions for the collected jobs and builds the final job dicts."""
        if not raw_jobs:
            print(f"[Indeed Provider] Completed scraping. Extracted 0 validated jobs ({pages_fetched} page(s) fetched).")
            return []

        print(f"[Indeed Provider] Collected {len(raw_jobs)} jobs across {pages_fetched} page(s). Fetching complete descriptions...")
        keys_to_fetch = [j["JobId"] for j in raw_jobs if not j["JobId"].startswith("indeed_")]
        job_details = fetch_indeed_job_details(keys_to_fetch, api_key, graphql_url)

        scraped_jobs = []
        for j in raw_jobs:
            detail = job_details.get(j["JobId"]) or {}
            full_jd = detail.get("description", "")
            if not j["Company"]:
                j["Company"] = detail.get("company")
            if detail.get("date_published"):
                # Exact publish time (epoch ms) beats the card's relative label, which the logged-out DOM often lacks
                j["DatePosted"] = to_iso_date(detail["date_published"])

            skills = j.pop("_skills", None) or []
            reqs = j.pop("_reqs", None) or []
            types = j.pop("_types", None) or []
            snippet = j.pop("_snippet", "")

            parts = [full_jd] if full_jd else [f"Position: {_position_line(j)}\nLocation: {j['Location']}"]
            meta_section = []
            if skills:
                meta_section.append("Skills / Technologies: " + ", ".join(skills))
            if reqs:
                meta_section.append("Requirements: " + ", ".join(reqs))
            if types:
                meta_section.append("Job Type: " + ", ".join(types))
            if j["Salary"]:
                meta_section.append("Compensation: " + j["Salary"])
            if meta_section:
                parts.append("\nKey Details:\n" + "\n".join(f"- {m}" for m in meta_section))
            if snippet and not full_jd:
                parts.append(f"Overview: {snippet}")
            j["Description"] = "\n\n".join(parts)

            scraped_jobs.append(j)
            if not j["Company"]:
                print(f"  -> [Indeed] Company name not found for {j['ReferenceURL']}; leaving it unset.")
            print(f"  -> [Indeed] Scraped: {_position_line(j)} (Canonical: {j['ReferenceURL']})")

        print(f"[Indeed Provider] Completed scraping. Extracted {len(scraped_jobs)} validated jobs ({pages_fetched} page(s) fetched).")
        return scraped_jobs
