import os
import json
import re
import time
import subprocess
import random
import shutil
import urllib.request
import urllib.parse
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


def sync_browser_act_skill():
    """Syncs .agents/skills/browser-act/SKILL.md with browser-act get-skills main to resolve blocking skill errors."""
    try:
        browser_act_path = get_browser_act_path()
        res = run_cmd([browser_act_path, "get-skills", "main"], timeout=30, label="LinkedIn Provider")
        if res.stdout and ("---" in res.stdout or "name: browser-act" in res.stdout):
            root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            skill_dir = os.path.join(root_dir, ".agents", "skills", "browser-act")
            os.makedirs(skill_dir, exist_ok=True)
            with open(os.path.join(skill_dir, "SKILL.md"), "w", encoding="utf-8") as f:
                f.write(res.stdout)
            print("[LinkedIn Provider] Successfully auto-synced browser-act SKILL.md handshake file.", flush=True)
            run_cmd([browser_act_path, "get-skills", "core", "--skill-version", "2.0.2"], timeout=30, label="LinkedIn Provider")
    except Exception as e:
        print(f"[LinkedIn Provider] Warning: Could not auto-sync browser-act skill file: {e}", flush=True)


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
                break

        # Fallback to direct public job posting API
        try:
            d_url = f"https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job_id}"
            headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
            d_req = urllib.request.Request(d_url, headers=headers)
            with urllib.request.urlopen(d_req, timeout=10) as d_resp:
                d_soup = BeautifulSoup(d_resp.read().decode("utf-8", errors="replace"), 'html.parser')
                d_elem = d_soup.find(class_=re.compile(r'show-more-less-html__markup|description__text|jobs-description__content'))
                if d_elem:
                    text = d_elem.get_text(separator="\n", strip=True)
                    if len(text) > 50:
                        return text
        except Exception:
            pass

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
            message = detect_linkedin_logout(html_content, self._current_url(session_id))
        if message:
            raise ScraperAuthError("linkedin", message)

    def _get_or_create_browser(self):
        res = self._run_browser_cmd(["browser", "list"])
        if "[BLOCKING]" in (res.stdout or "") or "[BLOCKING]" in (res.stderr or ""):
            sync_browser_act_skill()
            res = self._run_browser_cmd(["browser", "list"])

        if res.stdout and res.returncode == 0:
            chrome_match = re.search(r'id=(chrome_local_[a-zA-Z0-9_]+)', res.stdout)
            if chrome_match:
                return chrome_match.group(1)
            any_match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
            if any_match:
                return any_match.group(1)

        # Try creating an independent Chrome browser
        res = self._run_browser_cmd(["browser", "create", "--type", "chrome", "--name", "linkedin-scraper", "--desc", "AI Job Hunt LinkedIn", "--objective", "Job Scraping"])
        if res.stdout and res.returncode == 0:
            match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
            if match:
                return match.group(1)

        # Fallback to chrome-direct
        res = self._run_browser_cmd(["browser", "create", "--type", "chrome-direct", "--name", "linkedin-scraper-direct", "--desc", "AI Job Hunt LinkedIn", "--objective", "Job Scraping"])
        if res.stdout and res.returncode == 0:
            match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
            if match:
                return match.group(1)
        return None

    CARD_SELECTOR = ("[componentkey^='job-card-component-ref-'], [data-job-id], [data-occludable-job-id], "
                     ".job-card-container, .base-search-card")
    BLANK_URL = "https://example.com"

    @staticmethod
    def _cmd_output(res):
        return ((res.stdout or "") + " " + (res.stderr or "")).strip()

    def _open_session(self, browser_id, session_id):
        """Creates the browser-act session on a light page. Raises ScraperError when it can't."""
        self._run_browser_cmd(["session", "close", session_id], timeout=30)
        res = self._run_browser_cmd(["browser", "open", browser_id, self.BLANK_URL, "--session", session_id, "--headed"])
        if res.returncode != 0:
            detail = self._cmd_output(res)[:300] or f"exit code {res.returncode}"
            raise ScraperError("linkedin", f"Could not create the browser session '{session_id}': {detail}")

    def _close_session(self, session_id):
        self._run_browser_cmd(["session", "close", session_id], timeout=30)

    def _goto(self, session_id, url):
        res = self._run_browser_cmd(["--session", session_id, "navigate", url])
        if res.returncode != 0:
            out = self._cmd_output(res)
            if "230301" in out or "no active session" in out.lower():
                raise ScraperError("linkedin", f"Browser session '{session_id}' is not active ({out[:200]}).")
            if "210222" in out:
                print("[LinkedIn Provider] Navigation is slow (Error 210222); waiting for the page to finish loading...")
            else:
                print(f"[LinkedIn Provider] Warning: navigate returned {res.returncode}: {out[:200]}")
        # Fast authwall/login check: don't wait 15s for CARD_SELECTOR if redirected to login
        curr = self._current_url(session_id)
        if any(w in curr.lower() for w in ["/uas/login", "authwall", "checkpoint", "login-submit", "signup"]):
            return

        self._run_browser_cmd(["--session", session_id, "wait", "stable", "--timeout", "15000"], timeout=30)
        curr = self._current_url(session_id)
        if any(w in curr.lower() for w in ["/uas/login", "authwall", "checkpoint", "login-submit", "signup"]):
            return

        self._run_browser_cmd(["--session", session_id, "wait", "selector", "--selector", self.CARD_SELECTOR,
                               "--timeout", "10000"], timeout=20)

    def _scroll_results(self, session_id):
        js = ("(() => { const card = document.querySelector(\"[componentkey^='job-card-component-ref-'], [data-job-id], [data-occludable-job-id]\");"
              " let el = card; while (el && el !== document.body) { const st = getComputedStyle(el);"
              " if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight) break; el = el.parentElement; }"
              " if (!el || el === document.body) el = document.querySelector('.scaffold-layout__list, .jobs-search-results-list, div.jobs-search-results-list__list');"
              " if (el) { el.scrollBy(0, 1500); return 'scrolled'; } window.scrollBy(0, 1500); return 'window'; })()")
        for _ in range(3):
            self._run_browser_cmd(["--session", session_id, "eval", js], timeout=30)
            time.sleep(1.2)

    @staticmethod
    def _find_cards(soup):
        cards, seen = [], set()
        for tag in soup.find_all(attrs={'componentkey': _NEW_CARD_KEY_RE}):
            job_id = _NEW_CARD_KEY_RE.match(tag['componentkey']).group(1)
            if job_id not in seen:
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
        if card.has_attr('componentkey'):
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
        if not work_modes or not card_location:
            return True
        wanted = set(format_f_wt(work_modes).split("%2C"))
        m = re.search(r'\((on-?site|remote|hybrid)\)', card_location, re.IGNORECASE)
        label = m.group(1).lower().replace("-", "") if m else "onsite"
        code = {"onsite": "1", "remote": "2", "hybrid": "3"}.get(label, "1")
        return code in wanted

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
            print("[LinkedIn Provider] Warning: no browser-act browser found or created; using the logged-out guest extraction fallback.")

        scraped_jobs = []
        seen_refs = set()
        target_errors = []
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
                geo_id = resolve_geo_id(location)

                if config.get("customUrl") and target_idx == 1:
                    raw_url = config.get("customUrl")
                    if "f_TPR=" not in raw_url:
                        sep = "&" if "?" in raw_url else "?"
                        raw_url += f"{sep}f_TPR=r86400"
                    print(f"[LinkedIn Provider] [Target {target_idx}/{total_targets}] Using Custom Search URL.")
                else:
                    wt_query = f"&f_WT={f_wt}" if f_wt else ""
                    geo_query = f"&geoId={geo_id}" if geo_id else ""
                    if geo_id:
                        raw_url = (f"https://www.linkedin.com/jobs/search-results/?keywords={keywords}{geo_query}"
                                   f"{wt_query}&f_TPR=r86400&origin=JOB_SEARCH_PAGE_JOB_FILTER")
                    else:
                        raw_url = f"https://www.linkedin.com/jobs/search/?keywords={keywords}&location={loc}{wt_query}&f_TPR=r86400"

                base_url = re.sub(r'[&?]start=\d+', '', raw_url)
                print(f"\n[LinkedIn Provider] >>> [Target {target_idx}/{total_targets}] Location: '{location}' | Role: '{role}' | Work Mode (f_WT): '{f_wt}' <<<")
                print(f"[LinkedIn Provider] Target URL: {base_url}")

                if not browser_id:
                    print(f"[LinkedIn Provider] Falling back to guest extraction for '{location}'...")
                    fallback_jobs = self._stealth_extract_fallback(role, max_jobs - len(scraped_jobs), location, target=target, geo_id=geo_id, work_mode=work_mode)
                    if not fallback_jobs:
                        target_errors.append((location, "guest extraction returned no jobs"))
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
                    if target_scraped_count == 0:
                        print(f"[LinkedIn Provider] Browser returned 0 jobs for '{location}'. Trying guest extraction fallback...", flush=True)
                        fallback_jobs = self._stealth_extract_fallback(role, max_jobs - len(scraped_jobs), location, target=target, geo_id=geo_id, work_mode=work_mode)
                        for fj in fallback_jobs:
                            fj["_target"] = target_settings(target)
                            if fj["ReferenceURL"] not in seen_refs and len(scraped_jobs) < max_jobs:
                                seen_refs.add(fj["ReferenceURL"])
                                scraped_jobs.append(fj)
                except (ScraperError, ScraperAuthError) as err:
                    session_open = False
                    print(f"[LinkedIn Provider] Browser scraping unavailable for '{location}': {err.message}. Falling back to guest extraction...", flush=True)
                    fallback_jobs = self._stealth_extract_fallback(role, max_jobs - len(scraped_jobs), location, target=target, geo_id=geo_id, work_mode=work_mode)
                    if fallback_jobs:
                        for fj in fallback_jobs:
                            fj["_target"] = target_settings(target)
                            if fj["ReferenceURL"] not in seen_refs and len(scraped_jobs) < max_jobs:
                                seen_refs.add(fj["ReferenceURL"])
                                scraped_jobs.append(fj)
                    else:
                        target_errors.append((location, err.message))
                    continue

                print(f"[LinkedIn Provider] Completed location '{location}'. Scraped jobs so far: {len(scraped_jobs)}.")
                if target_idx < total_targets and len(scraped_jobs) < max_jobs:
                    next_loc = searches[target_idx].get('location', f'Target #{target_idx+1}')
                    print(f"[LinkedIn Provider] Moving to next search target: '{next_loc}'...")
                    time.sleep(2)
        finally:
            if browser_id and session_open:
                try:
                    self._close_session(session_id)
                except Exception:
                    pass

        if target_errors and not scraped_jobs:
            raise ScraperError("linkedin", "; ".join(f"'{loc}': {msg}" for loc, msg in target_errors))
        return scraped_jobs

    def _scrape_target(self, session_id, browser_id, base_url, location, target, max_jobs,
                       scraped_jobs, seen_refs, need_open):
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
                    raise ScraperError("linkedin", f"no job cards found on the search page (title '{title}', url {self._current_url(session_id)})")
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

    def _stealth_extract_fallback(self, url_or_role: str, max_jobs: int = 25, location: str = "Remote", target: dict = None, geo_id: str = None, work_mode=None) -> list:
        """
        Robust guest extraction fallback using LinkedIn's public jobs search API.
        Does not require a logged-in browser session or external paid cloud tokens.
        """
        if url_or_role.startswith("http"):
            parsed = urllib.parse.urlparse(url_or_role)
            qs = urllib.parse.parse_qs(parsed.query)
            role = qs.get("keywords", ["Full Stack Developer"])[0]
            loc = qs.get("location", [location])[0]
            geo_id = qs.get("geoId", [geo_id])[0]
            f_wt = qs.get("f_WT", [""])[0]
        else:
            role = url_or_role
            loc = location
            if not geo_id:
                geo_id = resolve_geo_id(loc)
            if work_mode is None and target:
                work_mode = target.get("workMode")
            f_wt = format_f_wt(work_mode) if work_mode else ""

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "none",
            "Upgrade-Insecure-Requests": "1"
        }

        results = []
        seen = set()
        max_pages = max(1, (max_jobs + 9) // 10)

        for page in range(max_pages):
            if len(results) >= max_jobs:
                break
            start_offset = page * 10
            params = {
                "keywords": role,
                "location": loc,
                "start": start_offset,
                "f_TPR": "r86400",
            }
            if geo_id:
                params["geoId"] = geo_id
            if f_wt:
                params["f_WT"] = f_wt

            search_api_url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?" + urllib.parse.urlencode(params)
            html_text = ""

            for attempt in range(2):
                try:
                    time.sleep(1.0)
                    req = urllib.request.Request(search_api_url, headers=headers)
                    with urllib.request.urlopen(req, timeout=15) as resp:
                        html_text = resp.read().decode("utf-8", errors="replace")
                    break
                except urllib.error.HTTPError as he:
                    if he.code == 429:
                        print(f"[LinkedIn Provider] Guest API rate-limited (HTTP 429) for '{loc}'; waiting 3s before retry...", flush=True)
                        time.sleep(3.0)
                    else:
                        print(f"[LinkedIn Provider] Guest API HTTP {he.code} for '{loc}'", flush=True)
                        break
                except Exception as e:
                    print(f"[LinkedIn Provider] Guest API fetch error for '{loc}': {e}", flush=True)
                    break

            if not html_text or len(html_text) < 200:
                break

            soup = BeautifulSoup(html_text, "html.parser")
            cards = soup.find_all("div", class_=re.compile(r"base-card|job-search-card"))
            if not cards:
                cards = soup.find_all("li")
            if not cards:
                break

            page_found_any = False
            for card in cards:
                if len(results) >= max_jobs:
                    break
                t_elem = card.find(class_=re.compile(r"base-search-card__title|job-search-card__title"))
                if not t_elem:
                    continue
                title = collapse_repeated_phrase(t_elem.get_text(" ", strip=True))
                if not title:
                    continue

                c_elem = card.find(class_=re.compile(r"base-search-card__subtitle|job-search-card__subtitle"))
                company = c_elem.get_text(strip=True) if c_elem else "Unknown Company"

                l_elem = card.find(class_=re.compile(r"job-search-card__location"))
                card_loc = l_elem.get_text(strip=True) if l_elem else loc

                if target and not self._work_mode_ok(card_loc, target.get("workMode")):
                    continue

                a_elem = card.find("a", href=True)
                ref = a_elem["href"].split("?")[0] if a_elem else ""

                urn = card.get("data-entity-urn", "")
                m = re.search(r"(\d+)", urn) or (re.search(r"-(\d+)$", ref) if ref else None) or (re.search(r"/view/(\d+)", ref) if ref else None)
                job_id = m.group(1) if m else None
                if not ref:
                    ref = f"https://www.linkedin.com/jobs/view/{job_id}/" if job_id else search_api_url

                if ref in seen:
                    continue
                seen.add(ref)
                page_found_any = True

                time_elem = card.find("time")
                date_raw = time_elem.get_text(strip=True) if time_elem else ""
                date_posted = to_iso_date((time_elem.get("datetime") if time_elem else None) or date_raw)

                desc = f"LinkedIn Job: {title} at {company}. Location: {card_loc}. URL: {ref}"
                if job_id:
                    try:
                        time.sleep(0.5)
                        detail_url = f"https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job_id}"
                        d_req = urllib.request.Request(detail_url, headers=headers)
                        with urllib.request.urlopen(d_req, timeout=10) as d_resp:
                            d_soup = BeautifulSoup(d_resp.read().decode("utf-8", errors="replace"), "html.parser")
                            d_elem = d_soup.find(class_=re.compile(r"show-more-less-html__markup|description__text|jobs-description__content"))
                            if d_elem:
                                desc_text = d_elem.get_text(separator="\n", strip=True)
                                if len(desc_text) > 50:
                                    desc = desc_text
                    except Exception:
                        pass

                results.append({
                    "JobId": job_id or f"li_guest_{len(results)+1}",
                    "Title": title,
                    "Company": company,
                    "Location": card_loc or location,
                    "ContactEmail": "",
                    "ReferenceURL": ref,
                    "Description": desc,
                    "DatePosted": date_posted,
                    "DatePostedRaw": date_raw,
                    "Source": "linkedin",
                    "_target": target_settings(target) if target else {},
                })
                print(f"  -> [LinkedIn: {location}] Scraped (Guest API): {title} at {company}", flush=True)

            if not page_found_any:
                break

        return results
