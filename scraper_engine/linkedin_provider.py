import os
import json
import re
import time
import subprocess
import random
import shutil
from bs4 import BeautifulSoup
from datetime import datetime
from .base import BaseScraperProvider, ScraperAuthError, detect_linkedin_logout, has_linkedin_job_cards
from .dates import to_iso_date
from .utils import run_cmd, collapse_repeated_phrase, target_settings, BROWSER_CMD_TIMEOUT

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: name.lower().strip()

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
        
        scraped_jobs = []
        seen_refs = set()
        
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
                raw_url = f"https://www.linkedin.com/jobs/search/?keywords={keywords}&location={loc}{wt_query}&f_TPR=r86400"
                
            base_url = re.sub(r'[&?]start=\d+', '', raw_url)
            print(f"\n[LinkedIn Provider] >>> [Target {target_idx}/{total_targets}] Location: '{location}' | Role: '{role}' | Work Mode (f_WT): '{f_wt}' <<<")
            print(f"[LinkedIn Provider] Target URL: {base_url}")
            
            if not browser_id:
                print(f"[LinkedIn Provider] Falling back to stealth-extract for '{location}'...")
                fallback_jobs = self._stealth_extract_fallback(base_url, max_jobs - len(scraped_jobs), location)
                for fj in fallback_jobs:
                    fj["_target"] = target_settings(target)
                    if fj["ReferenceURL"] not in seen_refs and len(scraped_jobs) < max_jobs:
                        seen_refs.add(fj["ReferenceURL"])
                        scraped_jobs.append(fj)
                continue
                
            start_url = f"{base_url}&start=0" if "?" in base_url else f"{base_url}?start=0"
            if target_idx == 1:
                self._run_browser_cmd(["browser", "open", browser_id, start_url, "--session", session_id, "--headed"])
            else:
                self._run_browser_cmd(["--session", session_id, "navigate", start_url])
            time.sleep(5)
            
            page = 1
            max_pages = max(1, (max_jobs + 24) // 25)
            target_scraped_count = 0
            
            while page <= max_pages and len(scraped_jobs) < max_jobs:
                start_val = (page - 1) * 25
                sep = "&" if "?" in base_url else "?"
                page_url = f"{base_url}{sep}start={start_val}"
                
                if page > 1:
                    self._run_browser_cmd(["--session", session_id, "navigate", page_url])
                    time.sleep(4)
                    
                # Scroll to load dynamically rendered cards
                for _ in range(2):
                    self._run_browser_cmd(["--session", session_id, "eval", 
                        "(() => { const el = document.querySelector('.scaffold-layout__list, .jobs-search-results-list, div.jobs-search-results-list__list'); if (el) { el.scrollBy(0, 800); } })()"])
                    time.sleep(1.5)
                    
                res = self._run_browser_cmd(["--session", session_id, "get", "html"])
                html_content = res.stdout or ""
                self._check_logged_out(session_id, html_content)
                if len(html_content) < 1000:
                    break
                    
                soup = BeautifulSoup(html_content, 'html.parser')
                raw_cards = soup.find_all(lambda tag: tag.has_attr('data-job-id') or tag.has_attr('data-occludable-job-id'))
                if not raw_cards:
                    raw_cards = soup.find_all('div', class_=re.compile(r'job-card-container|jobs-search-results__list-item|scaffold-layout__list-item|base-card'))
                    
                if not raw_cards:
                    break
                    
                page_found_any = False
                for card in raw_cards:
                    if len(scraped_jobs) >= max_jobs:
                        break
                    job_id = card.get('data-job-id') or card.get('data-occludable-job-id')
                    if not job_id:
                        link_elem = card.find('a', href=True)
                        if link_elem:
                            m = re.search(r'/view/(\d+)', link_elem['href']) or re.search(r'currentJobId=(\d+)', link_elem['href'])
                            if m:
                                job_id = m.group(1)
                                
                    title_elem = card.find(class_=re.compile(r'job-card-list__title|base-search-card__title|job-card-container__title|artdeco-entity-lockup__title'))
                    company_elem = card.find(class_=re.compile(r'job-card-container__primary-description|base-search-card__subtitle|artdeco-entity-lockup__subtitle'))
                    
                    if not title_elem:
                        continue
                        
                    title = self._parse_title(title_elem)
                    company = company_elem.get_text(strip=True) if company_elem else "Unknown Company"
                    
                    ref_url = f"https://www.linkedin.com/jobs/view/{job_id}/" if job_id else page_url
                    
                    if ref_url in seen_refs:
                        continue
                    seen_refs.add(ref_url)
                    page_found_any = True
                    
                    # Check for posted date
                    date_elem = card.find('time')
                    date_raw = date_elem.get_text(strip=True) if date_elem else ""
                    date_posted = to_iso_date((date_elem.get('datetime') if date_elem else None) or date_raw)
                    
                    # Full description extraction
                    desc = f"LinkedIn Job: {title} at {company}."
                    if job_id:
                        desc = self._fetch_job_detail(session_id, job_id, title) or desc

                                
                    scraped_jobs.append({
                        "JobId": job_id or f"li_{len(scraped_jobs)+1}",
                        "Title": title,
                        "Company": company,
                        "Location": location,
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
                    
                page += 1
                
            print(f"[LinkedIn Provider] Completed location '{location}'. Scraped {target_scraped_count} jobs.")
            if target_idx < total_targets and len(scraped_jobs) < max_jobs:
                next_loc = searches[target_idx].get('location', f'Target #{target_idx+1}')
                print(f"[LinkedIn Provider] Moving to next search target: '{next_loc}'...")
                time.sleep(3)
                
        return scraped_jobs

    def _stealth_extract_fallback(self, url: str, max_jobs: int, location: str) -> list:
        browser_act_path = get_browser_act_path()
        try:
            res = run_cmd([browser_act_path, "stealth-extract", url, "--content-type", "html"],
                          timeout=BROWSER_CMD_TIMEOUT, label="LinkedIn Provider")
            if not res.stdout:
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
        except Exception:
            return []
