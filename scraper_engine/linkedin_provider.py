import os
import json
import re
import time
import subprocess
import random
from bs4 import BeautifulSoup
from datetime import datetime
from .base import BaseScraperProvider

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: name.lower().strip()

def get_browser_act_path():
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path and (os.path.exists(env_path) or shutil.which(env_path)):
        return env_path
    import shutil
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

class LinkedInProvider(BaseScraperProvider):
    provider_id = "linkedin"
    name = "LinkedIn Jobs"
    description = "Authenticated and stealth job extraction from LinkedIn"

    def _run_browser_cmd(self, args):
        browser_act_path = get_browser_act_path()
        cmd = [browser_act_path] + args
        try:
            return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
        except Exception as e:
            print(f"[LinkedIn Provider] Browser command error: {e}")
            return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr=str(e))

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
        role = config.get("role", "Frontend Engineer")
        location = config.get("location", "Remote")
        work_mode = config.get("workMode", "Remote")
        
        keywords = role.replace(" ", "%20")
        loc = location.replace(" ", "%20")
        
        f_wt = "2" # Remote
        if work_mode.lower() == "hybrid":
            f_wt = "3"
        elif work_mode.lower() == "on-site":
            f_wt = "1"
            
        if config.get("customUrl"):
            raw_url = config.get("customUrl")
            if "f_TPR=" not in raw_url:
                sep = "&" if "?" in raw_url else "?"
                raw_url += f"{sep}f_TPR=r86400"
        else:
            raw_url = f"https://www.linkedin.com/jobs/search/?keywords={keywords}&location={loc}&f_WT={f_wt}&f_TPR=r86400"
            
        base_url = re.sub(r'[&?]start=\d+', '', raw_url)
        print(f"[LinkedIn Provider] Base Target URL: {base_url}")
        
        session_id = "linkedin-session"
        browser_id = self._get_or_create_browser()
        if not browser_id:
            print("[LinkedIn Provider] Failed to acquire browser session. Trying stealth-extract...")
            return self._stealth_extract_fallback(base_url, max_jobs, location)
            
        start_url = f"{base_url}&start=0" if "?" in base_url else f"{base_url}?start=0"
        self._run_browser_cmd(["browser", "open", browser_id, start_url, "--session", session_id, "--headed"])
        time.sleep(5)
        
        scraped_jobs = []
        page = 1
        max_pages = max(1, (max_jobs + 24) // 25)
        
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
            if len(html_content) < 1000:
                break
                
            soup = BeautifulSoup(html_content, 'html.parser')
            raw_cards = soup.find_all(lambda tag: tag.has_attr('data-job-id') or tag.has_attr('data-occludable-job-id'))
            if not raw_cards:
                raw_cards = soup.find_all('div', class_=re.compile(r'job-card-container|jobs-search-results__list-item|scaffold-layout__list-item|base-card'))
                
            if not raw_cards:
                break
                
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
                    
                title = re.sub(r'with verification.*', '', title_elem.get_text(strip=True), flags=re.IGNORECASE).strip()
                company = company_elem.get_text(strip=True) if company_elem else "Unknown Company"
                
                ref_url = f"https://www.linkedin.com/jobs/view/{job_id}/" if job_id else page_url
                
                # Check for posted date
                date_elem = card.find('time')
                date_posted = date_elem.get_text(strip=True) if date_elem else datetime.utcnow().strftime('%Y-%m-%d')
                
                # Full description extraction
                desc = f"LinkedIn Job: {title} at {company}."
                if job_id:
                    self._run_browser_cmd(["--session", session_id, "click", "--selector", f"div[data-job-id='{job_id}']"])
                    time.sleep(1.5)
                    d_res = self._run_browser_cmd(["--session", session_id, "get", "html", "--selector", ".scaffold-layout__detail, .jobs-search__job-details, .jobs-description__content"])
                    if d_res.stdout:
                        d_soup = BeautifulSoup(d_res.stdout, 'html.parser')
                        t = d_soup.get_text(separator="\n", strip=True)
                        if len(t) > 50:
                            desc = t
                            
                if not any(j["ReferenceURL"] == ref_url for j in scraped_jobs):
                    scraped_jobs.append({
                        "JobId": job_id or f"li_{len(scraped_jobs)+1}",
                        "Title": title,
                        "Company": company,
                        "Location": location,
                        "ContactEmail": "",
                        "ReferenceURL": ref_url,
                        "Description": desc,
                        "DatePosted": date_posted,
                        "Source": "linkedin",
                    })
                    print(f"  -> [LinkedIn] Scraped: {title} at {company}")
            page += 1
            
        return scraped_jobs

    def _stealth_extract_fallback(self, url: str, max_jobs: int, location: str) -> list:
        browser_act_path = get_browser_act_path()
        try:
            res = subprocess.run([browser_act_path, "stealth-extract", url, "--content-type", "html"], capture_output=True, text=True, encoding="utf-8")
            if not res.stdout:
                return []
            soup = BeautifulSoup(res.stdout, 'html.parser')
            cards = soup.find_all('div', class_=re.compile(r'base-card|job-search-card'))
            results = []
            for card in cards[:max_jobs]:
                t_elem = card.find(class_=re.compile(r'base-search-card__title'))
                c_elem = card.find(class_=re.compile(r'base-search-card__subtitle'))
                l_elem = card.find('a', href=True)
                if t_elem:
                    title = t_elem.get_text(strip=True)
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
                        "DatePosted": datetime.utcnow().strftime('%Y-%m-%d'),
                        "Source": "linkedin",
                    })
            return results
        except Exception:
            return []
