import os
import json
import re
import time
import subprocess
import urllib.parse
from datetime import datetime
from bs4 import BeautifulSoup
from .base import BaseScraperProvider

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

class IndeedProvider(BaseScraperProvider):
    provider_id = "indeed"
    name = "Indeed Jobs"
    description = "Stealth extraction of job postings from Indeed"

    def scrape(self, config: dict, max_jobs: int = 25) -> list:
        role = config.get("role", "Frontend Engineer")
        location = config.get("location", "Remote")
        
        keywords = urllib.parse.quote(role)
        loc = urllib.parse.quote(location)
        fromage = config.get("fromage", "1")
        radius = config.get("radius", "50")
        
        if config.get("customUrl"):
            url = config.get("customUrl")
        else:
            url = f"https://in.indeed.com/jobs?q={keywords}&l={loc}&fromage={fromage}&radius={radius}&from=searchOnDesktopSerp"
        print(f"[Indeed Provider] Prepared search URL: {url}")
        
        browser_act_path = get_browser_act_path()
        try:
            result = subprocess.run(
                [browser_act_path, "stealth-extract", url, "--content-type", "html"],
                capture_output=True, text=True, check=False, encoding="utf-8"
            )
            html_content = result.stdout or ""
        except Exception as e:
            print(f"[Indeed Provider] Extraction error: {e}")
            return []
            
        soup = BeautifulSoup(html_content, 'html.parser')
        # Avoid nested duplicate matches: check job_seen_beacon first, then fallback
        job_cards = soup.find_all('div', class_=re.compile(r'job_seen_beacon'))
        if not job_cards:
            job_cards = soup.find_all('div', class_=re.compile(r'tapItem'))
        if not job_cards:
            job_cards = soup.find_all('td', class_=re.compile(r'resultContent'))
            
        print(f"[Indeed Provider] Found {len(job_cards)} job cards. Parsing up to {max_jobs}...")
        
        scraped_jobs = []
        seen_keys = set()

        for card in job_cards:
            if len(scraped_jobs) >= max_jobs:
                break
            try:
                title_elem = card.find(['h2', 'span'], class_=re.compile(r'jobTitle')) or card.find('a', class_=re.compile(r'jcs-JobTitle'))
                company_elem = card.find('span', class_=re.compile(r'companyName')) or card.find('span', {'data-testid': 'company-name'})
                location_elem = card.find('div', class_=re.compile(r'companyLocation')) or card.find('div', {'data-testid': 'text-location'})
                link_elem = card.find('a', href=True)
                
                if not title_elem:
                    continue
                    
                title = title_elem.get_text(strip=True)
                company = company_elem.get_text(strip=True) if company_elem else "Unknown Company"
                job_loc = location_elem.get_text(strip=True) if location_elem else location
                
                ref_url = url
                if link_elem and link_elem.get('href'):
                    href = link_elem['href']
                    ref_url = ("https://in.indeed.com" + href) if href.startswith('/') else href
                    
                job_id = f"indeed_{len(scraped_jobs)+1}"
                m = re.search(r'jk=([a-zA-Z0-9]+)', ref_url)
                if m:
                    job_id = m.group(1)
                
                # Deduplication key to prevent duplicate cards on the same page
                dedup_key = job_id if not job_id.startswith("indeed_") else f"{title.lower()}_{company.lower()}"
                if dedup_key in seen_keys:
                    continue
                seen_keys.add(dedup_key)

                # Salary info if present
                salary_elem = card.find(class_=re.compile(r'salary-snippet|attribute_snippet'))
                salary_text = salary_elem.get_text(strip=True) if salary_elem else ""
                
                # Date posted
                date_elem = card.find(class_=re.compile(r'date|myJobsState'))
                date_posted = date_elem.get_text(strip=True) if date_elem else datetime.utcnow().strftime('%Y-%m-%d')
                    
                desc = f"Indeed Job: {title} at {company}. Location: {job_loc}."
                if salary_text:
                    desc += f" Compensation: {salary_text}."
                desc += f" View full posting: {ref_url}"
                
                scraped_jobs.append({
                    "JobId": job_id,
                    "Title": title,
                    "Company": company,
                    "Location": job_loc,
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Description": desc,
                    "DatePosted": date_posted,
                    "Source": "indeed",
                    "Salary": salary_text
                })
                print(f"  -> [Indeed] Scraped: {title} at {company}")
            except Exception:
                continue
                
        return scraped_jobs
