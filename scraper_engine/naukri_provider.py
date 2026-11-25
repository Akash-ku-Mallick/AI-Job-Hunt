import os
import json
import re
import time
import shutil
import subprocess
import urllib.parse
from datetime import datetime, timedelta
from bs4 import BeautifulSoup
from .base import BaseScraperProvider, ScraperError
from .utils import run_cmd
from .dates import to_iso_date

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

# Values offered by Naukri's "Freshness" filter (URL param jobAge)
NAUKRI_FRESHNESS_DAYS = {"1", "3", "7", "15", "30"}
SEARCH_PAGE_ATTEMPTS = 3
CARD_SELECTOR = ".srp-jobtuple-wrapper, .cust-job-tuple, [data-job-id]"
SESSION_ID = "naukri-session"
BLANK_URL = "https://example.com"
NO_RESULTS_MARKERS = ("no jobs found", "no results found", "no matching jobs", "we could not find any jobs",
                      "didn't match any jobs", "did not match any jobs")


def _min_page_gap() -> float:
    """Minimum seconds between two Naukri page loads (env NAUKRI_PAGE_GAP_SECONDS, default 3)."""
    try:
        return max(0.0, float(os.environ.get("NAUKRI_PAGE_GAP_SECONDS", "3")))
    except ValueError:
        return 3.0

def parse_posted_date(text: str) -> str:
    """
    Converts Naukri's relative posted labels ("Just now", "Today", "2 days ago",
    "3+ weeks ago", "30+ days ago") into a YYYY-MM-DD date string.
    """
    return to_iso_date(text)

class NaukriProvider(BaseScraperProvider):
    provider_id = "naukri"
    name = "Naukri Jobs"
    description = "High-precision unified multi-location developer & tech job extraction from Naukri.com"

    def _build_search_url(self, config: dict) -> str:
        """
        Builds a standard Naukri search URL with unified multi-location support.
        Freshness maps to Naukri's own "Freshness" filter (jobAge = 1/3/7/15/30 days).
        """
        role = config.get("role", "Full Stack Developer").strip()
        location = config.get("location", "Mohali, Noida").strip()
        experience = str(config.get("experience", "3")).strip()
        job_age = str(config.get("jobAge", "3")).strip()
        work_mode = str(config.get("workMode", "All")).strip().lower()

        # Split roles and locations by comma
        role_items = [r.strip() for r in re.split(r'[,/]+', role) if r.strip()]
        loc_items = [l.strip() for l in re.split(r'[,/]+', location) if l.strip()]

        k_param = ", ".join(role_items) if role_items else role
        l_param = ", ".join(loc_items) if loc_items else location

        # Generate slug for path
        primary_slug = "-".join([re.sub(r'[^a-zA-Z0-9]+', '-', r.lower()).strip('-') for r in role_items[:3]])
        if not primary_slug:
            primary_slug = "fullstack-developer"

        first_loc_slug = re.sub(r'[^a-zA-Z0-9]+', '-', loc_items[0].lower()).strip('-') if loc_items else ""
        path_slug = f"{primary_slug}-jobs-in-{first_loc_slug}" if first_loc_slug else f"{primary_slug}-jobs"

        query_dict = {
            "k": k_param,
            "l": l_param,
            "nignbevent_src": "jobsearchDeskGNB"
        }

        if experience and experience != "0":
            query_dict["experience"] = experience

        if job_age in NAUKRI_FRESHNESS_DAYS:
            query_dict["jobAge"] = job_age

        # Work mode mapping: Remote = 0 in wfhType, Hybrid = 1, etc.
        if work_mode in ["remote", "wfh", "work from home"]:
            query_dict["wfhType"] = "0"
        elif work_mode in ["hybrid"]:
            query_dict["wfhType"] = "1"

        query_string = urllib.parse.urlencode(query_dict)
        return f"https://www.naukri.com/{path_slug}?{query_string}"

    def _html_to_text(self, elem) -> str:
        """
        Converts a JD HTML block to readable plain text, keeping paragraph
        breaks and turning list items into bullet points.
        """
        for br in elem.find_all('br'):
            br.replace_with("\n")
        for li in elem.find_all('li'):
            li.insert(0, "\n- ")
        for block in elem.find_all(['p', 'div', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4']):
            block.append("\n")
        text = elem.get_text()
        lines = [re.sub(r'[ \t\xa0]+', ' ', ln).strip() for ln in text.splitlines()]
        text = "\n".join(lines)
        return re.sub(r'\n{3,}', "\n\n", text).strip()

    # --- page fetching -----------------------------------------------------------------------

    def _throttle(self):
        gap = _min_page_gap()
        last = getattr(self, "_last_load", 0.0)
        wait = gap - (time.time() - last)
        if wait > 0:
            time.sleep(wait)
        self._last_load = time.time()

    def _cmd(self, args, timeout=120):
        return run_cmd([self._browser_act_path] + args, timeout=timeout, label="Naukri Provider")

    @staticmethod
    def _out(res) -> str:
        return ((res.stdout or "") + " " + (res.stderr or "")).strip()

    def _find_browser_id(self):
        res = self._cmd(["browser", "list"], timeout=30)
        m = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout or "")
        return m.group(1) if m else None

    def _open_session(self) -> bool:
        """Opens a browser-act session on a light page (so a slow Naukri load can't prevent it). True on success."""
        browser_id = self._find_browser_id()
        if not browser_id:
            print("[Naukri Provider] No browser-act browser found; using stealth-extract.")
            return False
        self._cmd(["session", "close", SESSION_ID], timeout=30)  # drop a stale session from a crashed run
        res = self._cmd(["browser", "open", browser_id, BLANK_URL, "--session", SESSION_ID, "--headed"])
        if res.returncode != 0:
            print(f"[Naukri Provider] Could not open a browser session ({self._out(res)[:200]}); using stealth-extract.")
            return False
        self._session_open = True
        return True

    def _close_session(self):
        if getattr(self, "_session_open", False):
            self._cmd(["session", "close", SESSION_ID], timeout=30)
            self._session_open = False

    def _fetch_html(self, url: str, wait_selector: str = "") -> str:
        """Returns the rendered HTML of url ('' on failure), via the browser session or stealth-extract."""
        self._throttle()
        if getattr(self, "_session_open", False):
            res = self._cmd(["--session", SESSION_ID, "navigate", url])
            if res.returncode != 0:
                out = self._out(res)
                if "230301" in out or "no active session" in out.lower():
                    print("[Naukri Provider] Browser session lost; using stealth-extract.")
                    self._session_open = False
                elif "210222" in out:
                    print("[Naukri Provider] Navigation is slow (Error 210222); waiting for the page to finish loading...")
                else:
                    print(f"[Naukri Provider] Warning: navigate returned {res.returncode}: {out[:200]}")
            if getattr(self, "_session_open", False):
                self._cmd(["--session", SESSION_ID, "wait", "stable", "--timeout", "30000"], timeout=60)
                if wait_selector:
                    self._cmd(["--session", SESSION_ID, "wait", "selector", "--selector", wait_selector,
                               "--timeout", "15000"], timeout=40)
                res = self._cmd(["--session", SESSION_ID, "get", "html"])
                return res.stdout or ""
        res = self._cmd(["stealth-extract", url, "--content-type", "html"], timeout=60)
        if not (res.stdout or "").strip() and (res.stderr or "").strip():
            print(f"[Naukri Provider] stealth-extract failed: {res.stderr.strip()[:250]}")
        return res.stdout or ""

    def _fetch_search_cards(self, page_url: str) -> list:
        """
        Loads a search results page and returns its job cards. An empty result is retried (the results
        render late); a page that really says "no jobs found" returns [] without retrying. Raises
        ScraperError when no usable page could be loaded at all (browser failure, anti-bot page,
        unknown layout) so that is never mistaken for an empty search.
        """
        problem = ""
        for attempt in range(1, SEARCH_PAGE_ATTEMPTS + 1):
            html_content = self._fetch_html(page_url, CARD_SELECTOR)
            lower_html = html_content.lower()
            if len(html_content) < 500:
                problem = "the page came back empty (browser/network failure)"
                print(f"[Naukri Provider] Empty response (attempt {attempt}).")
            elif "srp-jobtuple" not in lower_html and ("verify you are human" in lower_html or "access denied" in lower_html or "captcha" in lower_html):
                problem = "an anti-bot/CAPTCHA page was served"
                print(f"[Naukri Provider] Anti-bot challenge encountered (attempt {attempt}).")
            else:
                soup = BeautifulSoup(html_content, 'html.parser')
                cards = soup.find_all('div', class_=re.compile(r'srp-jobtuple-wrapper|cust-job-tuple'))
                if not cards:
                    cards = soup.find_all('div', attrs={"data-job-id": True})
                if cards:
                    return cards
                page_text = soup.get_text(" ", strip=True).lower()
                if any(marker in page_text for marker in NO_RESULTS_MARKERS):
                    print("[Naukri Provider] Naukri reports no jobs found for this search (the search itself has no results).")
                    return []
                problem = "the page loaded but has no job cards and no 'no jobs found' message (layout may have changed)"
                print(f"[Naukri Provider] Search page rendered without job cards (attempt {attempt}).")
            if attempt < SEARCH_PAGE_ATTEMPTS:
                time.sleep(3 * attempt)
        raise ScraperError("naukri", f"Could not read the search results after {SEARCH_PAGE_ATTEMPTS} attempts: {problem}.")

    def _fetch_full_description(self, job_url: str) -> str:
        """
        Loads the job detail page and returns the full JD text.
        Returns an empty string on any failure so callers can fall back to the snippet.
        """
        if not job_url or not job_url.startswith("http"):
            return ""
        for attempt in range(2):
            if attempt:
                time.sleep(3)
            html_content = self._fetch_html(job_url, 'div[class*="dang-inner-html"], section[class*="job-desc-container"]')
            if len(html_content) < 500:
                continue
            soup = BeautifulSoup(html_content, 'html.parser')
            desc_elem = (
                soup.select_one('div[class*="dang-inner-html"]')
                or soup.select_one('section[class*="job-desc-container"]')
            )
            if desc_elem:
                return self._html_to_text(desc_elem)
        return ""

    def _get_page_url(self, base_url: str, page: int) -> str:
        """
        Appends pagination to Naukri URL:
        Page 1: https://www.naukri.com/...-jobs-in-mohali?k=...
        Page 2: https://www.naukri.com/...-jobs-in-mohali-2?k=...
        """
        if page <= 1:
            return base_url

        parsed = urllib.parse.urlparse(base_url)
        path = parsed.path
        # Remove any existing trailing page indicator (e.g. -2, -3)
        path = re.sub(r'-\d+$', '', path)
        new_path = f"{path}-{page}"
        return urllib.parse.urlunparse(parsed._replace(path=new_path))

    def scrape(self, config: dict, max_jobs: int = 25) -> list:
        base_url = self._build_search_url(config)
        print(f"[Naukri Provider] Base Search URL: {base_url}")
        print(f"[Naukri Provider] Target: max {max_jobs} jobs | Locations: '{config.get('location', 'All')}' | Exp: '{config.get('experience', 'Any')}' yrs")

        browser_act_path = get_browser_act_path()
        if not browser_act_path or not (os.path.exists(browser_act_path) or shutil.which(browser_act_path)):
            raise ScraperError("naukri", f"browser-act CLI not found at '{browser_act_path}'.")
        self._browser_act_path = browser_act_path
        self._session_open = False
        self._last_load = 0.0
        self._open_session()
        try:
            return self._scrape_pages(config, max_jobs, base_url)
        finally:
            self._close_session()

    def _scrape_pages(self, config: dict, max_jobs: int, base_url: str) -> list:

        # Load blacklist from MongoDB if available
        blacklisted_set = set()
        try:
            from mongo_client import get_db, normalize_company_name
            db = get_db()
            if db is not None:
                blacklisted_docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                blacklisted_set = {doc["normalized_company"] for doc in blacklisted_docs if "normalized_company" in doc}
        except Exception:
            normalize_company_name = lambda name: name.lower().strip()

        all_jobs = []
        seen_refs = set()
        seen_ids = set()
        page = 1
        max_pages = max(1, (max_jobs + 19) // 20)

        while page <= max_pages and len(all_jobs) < max_jobs:
            page_url = self._get_page_url(base_url, page)
            print(f"[Naukri Provider] Fetching page {page}/{max_pages}: {page_url}")

            cards = self._fetch_search_cards(page_url)
            if not cards:
                print(f"[Naukri Provider] No job cards on page {page}; stopping.")
                break

            page_added = 0
            for card in cards:
                if len(all_jobs) >= max_jobs:
                    break

                job_id = card.get('data-job-id') or ""
                
                title_elem = card.find('a', class_=re.compile(r'title', re.I))
                if not title_elem:
                    continue
                title = title_elem.get_text(strip=True)
                ref_url = title_elem.get('href') or ""

                if not job_id and ref_url:
                    m = re.search(r'-(\d+)$', ref_url.split('?')[0])
                    if m:
                        job_id = m.group(1)

                clean_ref = ref_url.split('?')[0] if ref_url else f"naukri_{job_id}"
                if clean_ref in seen_refs or (job_id and job_id in seen_ids):
                    continue

                seen_refs.add(clean_ref)
                if job_id:
                    seen_ids.add(job_id)

                comp_elem = card.find('a', class_=re.compile(r'comp-name|compName', re.I)) or card.find(class_=re.compile(r'comp-name|compName', re.I))
                company = comp_elem.get_text(strip=True) if comp_elem else "Confidential Company"

                # Check blacklist
                try:
                    norm_company = normalize_company_name(company)
                    if norm_company in blacklisted_set:
                        print(f"  -> [Blacklisted] Skipping job '{title}' at '{company}'")
                        continue
                except Exception:
                    pass

                exp_elem = card.find(class_=re.compile(r'expwdth|experience', re.I))
                exp_text = exp_elem.get_text(strip=True) if exp_elem else ""

                loc_elem = card.find(class_=re.compile(r'locWdth|location', re.I))
                location_text = loc_elem.get_text(strip=True) if loc_elem else config.get("location", "India")

                sal_elem = card.find(class_=re.compile(r'sal-wrap|salary', re.I))
                salary_text = sal_elem.get_text(strip=True) if sal_elem else "Not Disclosed"

                desc_elem = card.find(class_=re.compile(r'^job-desc$'))
                desc_snippet = desc_elem.get_text(separator=" ", strip=True) if desc_elem else ""

                # Full JD lives only on the detail page; the card snippet is truncated with "..."
                full_jd = self._fetch_full_description(clean_ref)
                if full_jd:
                    print(f"  -> [Naukri] Full JD fetched ({len(full_jd)} chars)")
                else:
                    print("  -> [Naukri] Full JD unavailable, falling back to card snippet")
                time.sleep(1)

                # Extract skill tags (only the <li> items, not the <ul> container)
                tags_el = card.find_all('li', class_=re.compile(r'tag-li', re.I))
                skills = []
                for t in tags_el:
                    txt = t.get_text(strip=True)
                    if txt and txt not in skills:
                        skills.append(txt)

                date_elem = card.find(class_=re.compile(r'job-post-day|date|posted', re.I))
                date_posted = parse_posted_date(date_elem.get_text(strip=True) if date_elem else "")

                full_desc_parts = [
                    f"Position: {title} at {company}",
                    f"Location: {location_text} | Experience: {exp_text} | Compensation: {salary_text}"
                ]
                if full_jd:
                    full_desc_parts.append(f"Job Description:\n{full_jd}")
                elif desc_snippet:
                    full_desc_parts.append(f"Overview:\n{desc_snippet}")
                if skills:
                    full_desc_parts.append(f"Skills Required: {', '.join(skills)}")

                job_item = {
                    "JobId": f"naukri_{job_id}" if job_id else f"naukri_{len(all_jobs)+1}",
                    "Title": title,
                    "Company": company,
                    "Location": location_text,
                    "ReferenceURL": clean_ref or page_url,
                    "Description": "\n\n".join(full_desc_parts),
                    "DatePosted": date_posted,
                    "Source": "naukri",
                    "Salary": salary_text,
                    "Experience": exp_text,
                    "Skills": skills,
                    "ContactEmail": ""
                }

                all_jobs.append(job_item)
                page_added += 1
                print(f"  -> [Naukri] Scraped: {title} at {company} ({location_text})")

            print(f"[Naukri Provider] Page {page} yielded {page_added} new jobs.")
            if page_added == 0:
                break
            page += 1
            time.sleep(2)

        print(f"[Naukri Provider] Extraction finished. Total raw jobs: {len(all_jobs)}")
        return all_jobs
