import os
import json
import re
import time
import subprocess
import random
import shutil
from bs4 import BeautifulSoup
from datetime import datetime
from .base import BaseScraperProvider, ScraperAuthError, ScraperError, detect_linkedin_logout, has_linkedin_job_cards
from .dates import to_iso_date
from .utils import run_cmd, collapse_repeated_phrase, target_settings, BROWSER_CMD_TIMEOUT

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: name.lower().strip()

_NEW_CARD_KEY_RE = re.compile(r'^job-card-component-ref-(\d+)$')

_GEO_ID_CACHE = {}


def resolve_geo_id(location: str):
    """
    Looks up LinkedIn's geoId for a location via the public guest typeahead (plain HTTP, no LinkedIn
    account involved). The new /jobs/search-results/ page drops a free-text `location=` but honours
    `geoId=`. Cached per process; returns None when it can't be resolved.
    """
    key = (location or "").strip().lower()
    if not key:
        return None
    if key in _GEO_ID_CACHE:
        return _GEO_ID_CACHE[key]
    geo_id = None
    try:
        import urllib.request, urllib.parse
        url = ("https://www.linkedin.com/jobs-guest/api/typeaheadHits?typeaheadType=GEO&query="
               + urllib.parse.quote(location.strip()))
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            hits = json.loads(resp.read().decode("utf-8"))
        if hits:
            geo_id = str(hits[0].get("id") or "") or None
    except Exception as e:
        print(f"[LinkedIn Provider] Could not resolve geoId for '{location}': {e}")
    _GEO_ID_CACHE[key] = geo_id
    return geo_id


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

def format_f_wt(work_modes) -> str:
    """
    Translates work_modes into LinkedIn f_WT query param.
    1 = On-site, 2 = Remote, 3 = Hybrid.
    Joined by '%2C' (e.g. '2%2C1', '2%2C1%2C3').
    """
    if not work_modes:
        return ""
    if isinstance(work_modes, str):
        if "%2C" in work_modes:
            return work_modes
        if "," in work_modes:
            parts = [p.strip() for p in work_modes.split(",")]
        else:
            parts = [work_modes.strip()]
    elif isinstance(work_modes, (list, tuple)):
        parts = [str(x).strip() for x in work_modes]
    else:
        parts = []

    name_to_code = {
        "on-site": "1",
        "onsite": "1",
        "1": "1",
        "remote": "2",
        "2": "2",
        "hybrid": "3",
        "3": "3",
    }

    codes = []
    for p in parts:
        code = name_to_code.get(p.lower())
        if code and code not in codes:
            codes.append(code)

    if not codes:
        return "2"
    return "%2C".join(codes)

class LinkedInProvider(BaseScraperProvider):
    provider_id = "linkedin"
    name = "LinkedIn Jobs"
    description = "Authenticated and stealth job extraction from LinkedIn"

    def _run_browser_cmd(self, args, timeout=BROWSER_CMD_TIMEOUT):
        cmd = [get_browser_act_path()] + args
        return run_cmd(cmd, timeout=timeout, label="LinkedIn Provider")

    @staticmethod
    def _parse_title(title_elem):
        """Reads the visible title (aria-hidden span) so the screen-reader copy doesn't duplicate it."""
        visible = title_elem.find('span', attrs={'aria-hidden': 'true'}) or title_elem.find('strong')
        if visible:
            raw = visible.get_text(" ", strip=True)
        else:
            copy = BeautifulSoup(str(title_elem), 'html.parser')
            for hidden in copy.find_all(class_=re.compile(r'visually-hidden')):
                hidden.decompose()
            raw = copy.get_text(" ", strip=True)
        raw = re.sub(r'with verification.*', '', raw, flags=re.IGNORECASE).strip()
        return collapse_repeated_phrase(raw)

    @staticmethod
    def _detail_matches(detail_html, job_id, title):
        """True when the detail pane shows this job (its id appears in the pane, or its title does)."""
        if not detail_html:
            return False
        if job_id and re.search(r'(?<!\d)' + re.escape(str(job_id)) + r'(?!\d)', detail_html):
            return True
        norm = lambda v: re.sub(r'[^a-z0-9]+', ' ', (v or '').lower()).strip()
        t = norm(title)
        return bool(t) and t in norm(BeautifulSoup(detail_html, 'html.parser').get_text(" ", strip=True))

    def _fetch_job_detail(self, session_id, job_id, title):
        """
        Clicks the job card and returns the detail pane text, only if the pane is verified to show this job.
        Otherwise falls back to loading /jobs/view/{id}/ directly. Returns "" when no verified JD is found,
        so a previous job's JD is never attached.
        """
        # New layout (2026): card div[componentkey=job-card-component-ref-<id>], pane div[componentkey=JobDetails_AboutTheJob_<id>]
        new_card = f"[componentkey='job-card-component-ref-{job_id}']"
        new_pane = f"[componentkey='JobDetails_AboutTheJob_{job_id}']"
        click = self._run_browser_cmd(["--session", session_id, "click", "--selector", new_card])
        if click.returncode == 0:
            self._run_browser_cmd(["--session", session_id, "wait", "selector", "--selector", new_pane,
                                   "--timeout", "10000"], timeout=30)
            d_res = self._run_browser_cmd(["--session", session_id, "get", "html", "--selector", new_pane])
            if d_res.returncode == 0 and self._detail_matches(d_res.stdout, job_id, title):
                text = BeautifulSoup(d_res.stdout, 'html.parser').get_text(separator="\n", strip=True)
                text = re.sub(r'^About the job\s*', '', text)
                if len(text) > 50:
                    return text
        else:
            # Old layout: div[data-job-id] / li[data-occludable-job-id] with a .jobs-search__job-details pane
            detail_selector = ".scaffold-layout__detail, .jobs-search__job-details, .jobs-description__content"
            for sel in (f"div[data-job-id='{job_id}']", f"li[data-occludable-job-id='{job_id}']", f"[data-job-id='{job_id}']"):
                click = self._run_browser_cmd(["--session", session_id, "click", "--selector", sel])
                if click.returncode != 0:
                    continue
                time.sleep(1.5)
                d_res = self._run_browser_cmd(["--session", session_id, "get", "html", "--selector", detail_selector])
                if d_res.returncode == 0 and self._detail_matches(d_res.stdout, job_id, title):
                    text = BeautifulSoup(d_res.stdout, 'html.parser').get_text(separator="\n", strip=True)
                    if len(text) > 50:
                        return text
                break  # the click landed but the pane shows another job; load the job page directly instead

        view_url = f"https://www.linkedin.com/jobs/view/{job_id}/"
        v_res = run_cmd([get_browser_act_path(), "stealth-extract", view_url, "--content-type", "html"],
                        timeout=BROWSER_CMD_TIMEOUT, label="LinkedIn Provider")
        if v_res.returncode == 0 and v_res.stdout and self._detail_matches(v_res.stdout, job_id, title):
            v_soup = BeautifulSoup(v_res.stdout, 'html.parser')
            desc_elem = v_soup.find(class_=re.compile(r'show-more-less-html__markup|jobs-description__content|description__text'))
            if desc_elem:
                text = desc_elem.get_text(separator="\n", strip=True)
                if len(text) > 50:
                    return text
        print(f"  -> [LinkedIn] Could not verify the detail pane for job {job_id}; keeping the card summary only.")
        return ""

    def _current_url(self, session_id):
        res = self._run_browser_cmd(["--session", session_id, "eval", "window.location.href"], timeout=30)
        return (res.stdout or "").strip() if res.returncode == 0 else ""

    def _check_logged_out(self, session_id, html_content):
        """Raises ScraperAuthError when the loaded search page is a login wall with no job cards."""
        if not html_content:
            return
        message = detect_linkedin_logout(html_content)
        if message is None and not has_linkedin_job_cards(html_content):
            # No cards and no wall text in the HTML: the final URL shows a login redirect
            message = detect_linkedin_logout(html_content, self._current_url(session_id))
        if message:
            raise ScraperAuthError("linkedin", message)

    def _get_or_create_browser(self):
        res = self._run_browser_cmd(["browser", "list"])
        if res.stdout:
            match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
            if match:
                return match.group(1)
        res = self._run_browser_cmd(["browser", "create", "--type", "chrome-direct", "--name", "linkedin-scraper", "--desc", "AI Job Hunt LinkedIn", "--objective", "Job Scraping"])
        if res.stdout:
            match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
            if match:
                return match.group(1)
        return None

    # --- browser session helpers -----------------------------------------------------------------

    # Any of these means job cards are on the page (new 2026 layout first, then the older layouts).
    CARD_SELECTOR = ("[componentkey^='job-card-component-ref-'], [data-job-id], [data-occludable-job-id], "
                     ".job-card-container, .base-search-card")
    # A light page to create the session on: opening LinkedIn directly with `browser open` fails with
    # "Error 210222: Navigation did not reach DOMContentLoaded" and then no session exists.
    BLANK_URL = "https://example.com"

    @staticmethod
    def _cmd_output(res):
        return ((res.stdout or "") + " " + (res.stderr or "")).strip()

    def _open_session(self, browser_id, session_id):
        """Creates the browser-act session on a light page. Raises ScraperError when it can't."""
        self._run_browser_cmd(["session", "close", session_id], timeout=30)  # drop a stale session from a crashed run
        res = self._run_browser_cmd(["browser", "open", browser_id, self.BLANK_URL, "--session", session_id, "--headed"])
        if res.returncode != 0:
            detail = self._cmd_output(res)[:300] or f"exit code {res.returncode}"
            raise ScraperError("linkedin", f"Could not create the browser session '{session_id}': {detail}")

    def _close_session(self, session_id):
        self._run_browser_cmd(["session", "close", session_id], timeout=30)

    def _goto(self, session_id, url):
        """
        Navigates the session to url and waits for the page to settle. LinkedIn's search page often
        misses browser-act's DOMContentLoaded deadline (Error 210222) but finishes loading if we keep
        waiting, so that error is only a warning. Raises ScraperError when the session is gone.
        """
        res = self._run_browser_cmd(["--session", session_id, "navigate", url])
        if res.returncode != 0:
            out = self._cmd_output(res)
            if "230301" in out or "no active session" in out.lower():
                raise ScraperError("linkedin", f"Browser session '{session_id}' is not active ({out[:200]}).")
            if "210222" in out:
                print("[LinkedIn Provider] Navigation is slow (Error 210222); waiting for the page to finish loading...")
            else:
                print(f"[LinkedIn Provider] Warning: navigate returned {res.returncode}: {out[:200]}")
        self._run_browser_cmd(["--session", session_id, "wait", "stable", "--timeout", "30000"], timeout=60)
        self._run_browser_cmd(["--session", session_id, "wait", "selector", "--selector", self.CARD_SELECTOR,
                               "--timeout", "15000"], timeout=40)

    def _scroll_results(self, session_id):
        """Scrolls the results list (the scrollable ancestor of the first card) so lazy cards render."""
        js = ("(() => { const card = document.querySelector(\"[componentkey^='job-card-component-ref-'], [data-job-id], [data-occludable-job-id]\");"
              " let el = card; while (el && el !== document.body) { const st = getComputedStyle(el);"
              " if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight) break; el = el.parentElement; }"
              " if (!el || el === document.body) el = document.querySelector('.scaffold-layout__list, .jobs-search-results-list, div.jobs-search-results-list__list');"
              " if (el) { el.scrollBy(0, 1500); return 'scrolled'; } window.scrollBy(0, 1500); return 'window'; })()")
        for _ in range(3):
            self._run_browser_cmd(["--session", session_id, "eval", js], timeout=30)
            time.sleep(1.2)

    # --- card parsing --------------------------------------------------------------------------

    @staticmethod
    def _find_cards(soup):
        """Returns [(card, job_id)] in page order, one per job (new componentkey cards, else the old layouts)."""
        cards, seen = [], set()
        for tag in soup.find_all(attrs={'componentkey': _NEW_CARD_KEY_RE}):
            job_id = _NEW_CARD_KEY_RE.match(tag['componentkey']).group(1)
            if job_id not in seen:  # the card's inner wrapper repeats the key; the outer one comes first
                seen.add(job_id)
                cards.append((tag, job_id))
        if cards:
            return cards
        raw = soup.find_all(lambda tag: tag.has_attr('data-job-id') or tag.has_attr('data-occludable-job-id'))
        if not raw:
            raw = soup.find_all('div', class_=re.compile(r'job-card-container|jobs-search-results__list-item|scaffold-layout__list-item|base-card'))
        for card in raw:
            job_id = card.get('data-job-id') or card.get('data-occludable-job-id')
            if not job_id:
                link_elem = card.find('a', href=True)
                if link_elem:
                    m = re.search(r'/view/(\d+)', link_elem['href']) or re.search(r'currentJobId=(\d+)', link_elem['href'])
                    if m:
                        job_id = m.group(1)
            cards.append((card, job_id))
        return cards

    @classmethod
    def _parse_card(cls, card):
        """Returns {title, company, location, date_raw, date_attr} for a card (either layout), or None."""
        if card.has_attr('componentkey'):
            # New layout: obfuscated classes; <p> order is title, company, location, then badges and "Posted ..."
            paras = [p for p in card.find_all('p') if p.get_text(strip=True)]
            if not paras:
                return None
            title = cls._parse_title(paras[0])
            title = re.sub(r'^Selected,\s*', '', title)
            title = re.sub(r'\s*\(Verified job\)\s*$', '', title).strip()
            company = paras[1].get_text(" ", strip=True) if len(paras) > 1 else ""
            loc = paras[2].get_text(" ", strip=True) if len(paras) > 2 else ""
            date_raw = ""
            for p in paras[1:]:
                visible = p.find('span', attrs={'aria-hidden': 'true'})
                text = (visible or p).get_text(" ", strip=True)
                full = p.get_text(" ", strip=True)
                if re.match(r'^(Re)?posted\b', full, re.IGNORECASE) or re.search(r'\bago$|^just now$|^today$', text, re.IGNORECASE):
                    date_raw = text
                    break
            time_elem = card.find('time')
            return {"title": title, "company": company, "location": loc,
                    "date_raw": date_raw or (time_elem.get_text(strip=True) if time_elem else ""),
                    "date_attr": time_elem.get('datetime') if time_elem else None}
        title_elem = card.find(class_=re.compile(r'job-card-list__title|base-search-card__title|job-card-container__title|artdeco-entity-lockup__title'))
        if not title_elem:
            return None
        company_elem = card.find(class_=re.compile(r'job-card-container__primary-description|base-search-card__subtitle|artdeco-entity-lockup__subtitle'))
        time_elem = card.find('time')
        return {"title": cls._parse_title(title_elem),
                "company": company_elem.get_text(strip=True) if company_elem else "",
                "location": "",
                "date_raw": time_elem.get_text(strip=True) if time_elem else "",
                "date_attr": time_elem.get('datetime') if time_elem else None}

    @staticmethod
    def _work_mode_ok(card_location, work_modes):
        """
        The new search page ignores f_WT, so enforce the work mode on the card: its location reads
        "Gurugram (Hybrid)" / "(Remote)" / "(On-site)", and an unlabelled location is an on-site job.
        """
        if not work_modes or not card_location:
            return True
        wanted = set(format_f_wt(work_modes).split("%2C"))
        m = re.search(r'\((on-?site|remote|hybrid)\)', card_location, re.IGNORECASE)
        label = m.group(1).lower().replace("-", "") if m else "onsite"
        code = {"onsite": "1", "remote": "2", "hybrid": "3"}[label]
        return code in wanted

    # --- scrape ----------------------------------------------------------------------------------

    def scrape(self, config: dict, max_jobs: int = 25) -> list:
        searches = config.get("searches")
        if not searches or not isinstance(searches, list):
            searches = [{
                "role": config.get("role", "Frontend Engineer"),
                "location": config.get("location", "Remote"),
                "workMode": config.get("workMode", "Remote"),
                "salaryMin": config.get("salaryMin", ""),
                "customInstructions": config.get("customInstructions", "")
            }]

        total_targets = len(searches)
        print(f"[LinkedIn Provider] Initializing multi-target search across {total_targets} location(s)...")

        session_id = "linkedin-session"
        browser_id = self._get_or_create_browser()
        if not browser_id:
            print("[LinkedIn Provider] Warning: no browser-act browser found or created; using the logged-out stealth-extract fallback.")

        scraped_jobs = []
        seen_refs = set()
        target_errors = []  # (location, message) for targets that failed outright
        session_open = False

        try:
            for target_idx, target in enumerate(searches, 1):
                if len(scraped_jobs) >= max_jobs:
                    break

                role = (target.get("role") or config.get("role", "Frontend Engineer")).strip()
                location = (target.get("location") or config.get("location", "Remote")).strip()
                work_mode = target.get("workMode") or config.get("workMode", ["2"])

                keywords = role.replace(" ", "%20")
                loc = location.replace(" ", "%20")
                f_wt = format_f_wt(work_mode)

                if config.get("customUrl") and target_idx == 1:
                    raw_url = config.get("customUrl")
                    if "f_TPR=" not in raw_url:
                        sep = "&" if "?" in raw_url else "?"
                        raw_url += f"{sep}f_TPR=r86400"
                    print(f"[LinkedIn Provider] [Target {target_idx}/{total_targets}] Using Custom Search URL.")
                else:
                    wt_query = f"&f_WT={f_wt}" if f_wt else ""
                    geo_id = resolve_geo_id(location)
                    geo_query = f"&geoId={geo_id}" if geo_id else ""
                    if geo_id:
                        # /jobs/search/ redirects to /jobs/search-results/ and drops location + f_WT; going straight
                        # to the new page keeps geoId (f_WT is still ignored there, so work mode is filtered on the cards).
                        raw_url = (f"https://www.linkedin.com/jobs/search-results/?keywords={keywords}{geo_query}"
                                   f"{wt_query}&f_TPR=r86400&origin=JOB_SEARCH_PAGE_JOB_FILTER")
                    else:
                        raw_url = f"https://www.linkedin.com/jobs/search/?keywords={keywords}&location={loc}{wt_query}&f_TPR=r86400"

                base_url = re.sub(r'[&?]start=\d+', '', raw_url)
                print(f"\n[LinkedIn Provider] >>> [Target {target_idx}/{total_targets}] Location: '{location}' | Role: '{role}' | Work Mode (f_WT): '{f_wt}' <<<")
                print(f"[LinkedIn Provider] Target URL: {base_url}")

                if not browser_id:
                    print(f"[LinkedIn Provider] Falling back to stealth-extract for '{location}'...")
                    fallback_jobs = self._stealth_extract_fallback(base_url, max_jobs - len(scraped_jobs), location)
                    if not fallback_jobs:
                        target_errors.append((location, "no browser-act browser, and the stealth-extract fallback returned no jobs"))
                    for fj in fallback_jobs:
                        fj["_target"] = target_settings(target)
                        if fj["ReferenceURL"] not in seen_refs and len(scraped_jobs) < max_jobs:
                            seen_refs.add(fj["ReferenceURL"])
                            scraped_jobs.append(fj)
                    continue

                try:
                    target_scraped_count = self._scrape_target(
                        session_id, browser_id, base_url, location, target, max_jobs,
                        scraped_jobs, seen_refs, need_open=not session_open)
                    session_open = True
                except ScraperError as err:
                    session_open = False  # reopen the session for the next target
                    print(f"[LinkedIn Provider] ERROR for '{location}': {err.message}", flush=True)
                    target_errors.append((location, err.message))
                    continue

                print(f"[LinkedIn Provider] Completed location '{location}'. Scraped {target_scraped_count} jobs.")
                if target_idx < total_targets and len(scraped_jobs) < max_jobs:
                    next_loc = searches[target_idx].get('location', f'Target #{target_idx+1}')
                    print(f"[LinkedIn Provider] Moving to next search target: '{next_loc}'...")
                    time.sleep(3)
        finally:
            if browser_id:
                self._close_session(session_id)

        if target_errors and not scraped_jobs:
            raise ScraperError("linkedin", "; ".join(f"'{loc}': {msg}" for loc, msg in target_errors))
        return scraped_jobs

    def _scrape_target(self, session_id, browser_id, base_url, location, target, max_jobs,
                       scraped_jobs, seen_refs, need_open):
        """Scrapes one search target into scraped_jobs. Returns the count added; raises ScraperError/ScraperAuthError."""
        if need_open:
            self._open_session(browser_id, session_id)

        max_pages = max(1, (max_jobs + 24) // 25)
        target_scraped_count = 0
        sep = "&" if "?" in base_url else "?"

        for page in range(1, max_pages + 1):
            if len(scraped_jobs) >= max_jobs:
                break
            page_url = f"{base_url}{sep}start={(page - 1) * 25}"
            self._goto(session_id, page_url)
            self._scroll_results(session_id)

            res = self._run_browser_cmd(["--session", session_id, "get", "html"])
            html_content = res.stdout or ""
            self._check_logged_out(session_id, html_content)
            if res.returncode != 0 or len(html_content) < 1000:
                problem = (f"search page {page} came back empty ({len(html_content)} bytes"
                           f"{', ' + self._cmd_output(res)[:200] if res.returncode != 0 else ''})")
                if page == 1:
                    raise ScraperError("linkedin", problem)
                print(f"[LinkedIn Provider] Warning: {problem}; stopping pagination.")
                break

            soup = BeautifulSoup(html_content, 'html.parser')
            cards = self._find_cards(soup)
            if not cards:
                page_text = soup.get_text(" ", strip=True).lower()
                if re.search(r"no matching jobs|no jobs found|no results found|didn.t find any jobs", page_text):
                    print(f"[LinkedIn Provider] No matching jobs for '{location}' (page {page}).")
                    break
                if page == 1:
                    title = soup.title.get_text(strip=True) if soup.title else ""
                    raise ScraperError("linkedin", f"no job cards found on the search page (title '{title}', "
                                                   f"url {self._current_url(session_id)}); the page layout may have changed")
                break

            page_found_any = False
            for card, job_id in cards:
                if len(scraped_jobs) >= max_jobs:
                    break
                info = self._parse_card(card)
                if not info or not info["title"]:
                    continue
                if not self._work_mode_ok(info["location"], target.get("workMode")):
                    continue
                title = info["title"]
                company = info["company"] or "Unknown Company"
                ref_url = f"https://www.linkedin.com/jobs/view/{job_id}/" if job_id else page_url
                if ref_url in seen_refs:
                    continue
                seen_refs.add(ref_url)
                page_found_any = True

                date_raw = info["date_raw"]
                date_posted = to_iso_date(info["date_attr"] or date_raw)

                desc = f"LinkedIn Job: {title} at {company}."
                if job_id:
                    desc = self._fetch_job_detail(session_id, job_id, title) or desc

                scraped_jobs.append({
                    "JobId": job_id or f"li_{len(scraped_jobs)+1}",
                    "Title": title,
                    "Company": company,
                    "Location": info["location"] or location,
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Description": desc,
                    "DatePosted": date_posted,
                    "DatePostedRaw": date_raw,
                    "Source": "linkedin",
                    "_target": target_settings(target),
                })
                target_scraped_count += 1
                print(f"  -> [LinkedIn: {location}] Scraped: {title} at {company}")

            if not page_found_any:
                break
        return target_scraped_count

    def _stealth_extract_fallback(self, url: str, max_jobs: int, location: str) -> list:
        browser_act_path = get_browser_act_path()
        try:
            res = run_cmd([browser_act_path, "stealth-extract", url, "--content-type", "html"],
                          timeout=BROWSER_CMD_TIMEOUT, label="LinkedIn Provider")
            if not res.stdout:
                print(f"[LinkedIn Provider] stealth-extract returned no HTML (exit {res.returncode}): {(res.stderr or '').strip()[:200]}")
                return []
            message = detect_linkedin_logout(res.stdout)
            if message:
                raise ScraperAuthError("linkedin", message)
            soup = BeautifulSoup(res.stdout, 'html.parser')
            cards = soup.find_all('div', class_=re.compile(r'base-card|job-search-card'))
            results = []
            for card in cards[:max_jobs]:
                t_elem = card.find(class_=re.compile(r'base-search-card__title'))
                time_elem = card.find('time')
                date_raw = time_elem.get_text(strip=True) if time_elem else ""
                c_elem = card.find(class_=re.compile(r'base-search-card__subtitle'))
                l_elem = card.find('a', href=True)
                if t_elem:
                    title = collapse_repeated_phrase(t_elem.get_text(" ", strip=True))
                    company = c_elem.get_text(strip=True) if c_elem else "Unknown"
                    ref = l_elem['href'].split('?')[0] if l_elem else url
                    results.append({
                        "JobId": f"li_fallback_{len(results)+1}",
                        "Title": title,
                        "Company": company,
                        "Location": location,
                        "ContactEmail": "",
                        "ReferenceURL": ref,
                        "Description": f"LinkedIn Job: {title} at {company}. URL: {ref}",
                        "DatePosted": to_iso_date((time_elem.get('datetime') if time_elem else None) or date_raw),
                        "DatePostedRaw": date_raw,
                        "Source": "linkedin",
                    })
            return results
        except ScraperAuthError:
            raise
        except Exception as e:
            print(f"[LinkedIn Provider] stealth-extract fallback failed: {e}")
            return []
