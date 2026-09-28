import os
import json
import re
import time
import urllib.request
import urllib.parse
from datetime import datetime
from bs4 import BeautifulSoup
from .base import BaseScraperProvider
from .dates import to_iso_date

# Standard Location Mapping for Hirist
LOCATION_ID_MAP = {
    "gurgaon": 37,
    "gurugram": 37,
    "delhi": 1,
    "delhi ncr": 1,
    "noida": 38,
    "bangalore": 3,
    "bengaluru": 3,
    "chandigarh": 14,
    "bhubaneshwar": 65,
    "bhubaneswar": 65,
    "pune": 7,
    "mumbai": 2,
    "hyderabad": 6,
    "chennai": 4,
    "kolkata": 5,
    "ahmedabad": 8,
    "jaipur": 15,
    "kochi": 12,
    "indore": 18
}

CATEGORY_ID_MAP = {
    "full stack": 16,
    "mern": 16,
    "mean": 16,
    "frontend": 2,
    "react": 2,
    "ui": 2,
    "backend": 1,
    "node": 1,
    "python": 1,
    "java": 1,
    "mobile": 5,
    "react native": 5,
    "android": 5,
    "ios": 5,
    "devops": 8,
    "ai": 14,
    "ml": 14,
    "data science": 2
}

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

class HiristProvider(BaseScraperProvider):
    provider_id = "hirist"
    name = "Hirist Jobs"
    description = "High-precision extraction of developer & tech roles from Hirist.tech"

    def _resolve_locations(self, loc_input: str) -> str:
        """Converts user location string into comma-separated Hirist location IDs."""
        if not loc_input:
            return "37,1" # Default Gurgaon / Delhi NCR
        
        parts = re.split(r'[,/_\s]+', loc_input.lower())
        matched_ids = set()
        for p in parts:
            p = p.strip()
            if p in LOCATION_ID_MAP:
                matched_ids.add(LOCATION_ID_MAP[p])
        
        if not matched_ids:
            # Fallback to Delhi NCR + Gurgaon
            return "37,1"
        return ",".join(map(str, sorted(matched_ids)))

    def _resolve_category(self, role: str) -> str:
        """Resolves target role to Hirist categoryId."""
        role_lower = (role or "").lower()
        for k, cat_id in CATEGORY_ID_MAP.items():
            if k in role_lower:
                return str(cat_id)
        return "16" # Default Full Stack

    def _parse_custom_url(self, custom_url: str) -> dict:
        """Extracts categoryId and filter params from custom Hirist URL."""
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5'
        }
        try:
            req = urllib.request.Request(custom_url, headers=headers)
            with urllib.request.urlopen(req, timeout=12) as resp:
                html = resp.read().decode('utf-8', errors='ignore')
                soup = BeautifulSoup(html, 'html.parser')
                next_data = soup.find('script', id='__NEXT_DATA__')
                if next_data and next_data.string:
                    parsed = json.loads(next_data.string)
                    page_props = parsed.get('props', {}).get('pageProps', {})
                    cat_id = str(page_props.get('categoryId', '16'))
                    filters = page_props.get('filters', {})
                    loc_val = filters.get('loc', [])
                    loc_str = ",".join(map(str, loc_val)) if isinstance(loc_val, list) else str(loc_val)
                    return {
                        "categoryId": cat_id,
                        "loc": loc_str,
                        "minexp": str(filters.get('minexp', '2')),
                        "maxexp": str(filters.get('maxexp', '3')),
                        "posting": str(filters.get('posting', '3')),
                    }
        except Exception as e:
            print(f"[Hirist Provider] Error pre-parsing customUrl '{custom_url}': {e}")
        
        # Fallback to query parameter regex
        parsed_url = urllib.parse.urlparse(custom_url)
        q = urllib.parse.parse_qs(parsed_url.query)
        return {
            "categoryId": "16",
            "loc": "37,1",
            "minexp": q.get('minexp', ['2'])[0],
            "maxexp": q.get('maxexp', ['3'])[0],
            "posting": q.get('posting', ['3'])[0]
        }

    def scrape(self, config: dict, max_jobs: int = 25) -> list:
        role = config.get("role", "Full Stack Developer")
        custom_url = config.get("customUrl", "").strip()
        
        if custom_url and "hirist.tech" in custom_url:
            print(f"[Hirist Provider] Using Custom Hirist URL: {custom_url}")
            url_params = self._parse_custom_url(custom_url)
            cat_id = url_params.get("categoryId", "16")
            loc_ids = url_params.get("loc", "37,1")
            minexp = url_params.get("minexp", "2")
            maxexp = url_params.get("maxexp", "3")
            posting = url_params.get("posting", "3")
        else:
            cat_id = self._resolve_category(role)
            loc_ids = self._resolve_locations(config.get("location", "Gurgaon"))
            minexp = str(config.get("minexp", "2"))
            maxexp = str(config.get("maxexp", "3"))
            posting = str(config.get("posting", "3"))

        print(f"[Hirist Provider] Querying Category={cat_id} | Exp={minexp}-{maxexp} yrs | LocIDs={loc_ids} | Posting={posting}d")

        api_headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*',
            'version': '2',
            'Origin': 'https://www.hirist.tech',
            'Referer': custom_url or 'https://www.hirist.tech/'
        }

        all_jobs = []
        page = 0
        limit_per_page = 20
        max_pages = max(1, (max_jobs + limit_per_page - 1) // limit_per_page)

        while page < max_pages and len(all_jobs) < max_jobs:
            api_url = (
                f"https://gladiator.hirist.tech/job/category/?"
                f"minexp={minexp}&maxexp={maxexp}&page={page}&loc={loc_ids}"
                f"&industry=&posting={posting}&categoryId={cat_id}&size={limit_per_page}"
            )
            print(f"[Hirist Provider] Fetching page {page}: {api_url}")

            try:
                req = urllib.request.Request(api_url, headers=api_headers)
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    jobs_list = data.get('data', [])
                    if not jobs_list:
                        break

                    for raw in jobs_list:
                        job_id = str(raw.get('id', ''))
                        title = raw.get('title', '')
                        co_data = raw.get('companyData') or {}
                        company = co_data.get('companyName') or 'Confidential Company'
                        
                        loc_names = [l.get('name', '') for l in raw.get('locations', []) if l.get('name')]
                        location = ", ".join(loc_names) if loc_names else raw.get('createdByAlias', 'India')
                        
                        tags = [t.get('name', '') for t in raw.get('tags', []) if t.get('name')]
                        exp_str = f"{raw.get('min', 0)}-{raw.get('max', 0)} yrs"
                        
                        # Date posted calculation
                        created_ms = raw.get('createdTimeMs') or raw.get('createdTime')
                        date_posted_str = "Recently"
                        if created_ms:
                            try:
                                dt = datetime.fromtimestamp(created_ms / 1000.0)
                                days_ago = (datetime.now() - dt).days
                                if days_ago == 0:
                                    date_posted_str = "Posted today"
                                elif days_ago == 1:
                                    date_posted_str = "Posted 1 day ago"
                                else:
                                    date_posted_str = f"Posted {days_ago} days ago"
                            except Exception:
                                pass

                        ref_url = raw.get('jobDetailUrl') or f"https://www.hirist.tech/j/{job_id}"
                        
                        # Fetch full JD description & recruiter contact info
                        desc_text = ""
                        contact_email = ""
                        try:
                            det_url = f"https://gladiator.hirist.tech/job/detail?jobcode={job_id}"
                            det_req = urllib.request.Request(det_url, headers=api_headers)
                            with urllib.request.urlopen(det_req, timeout=8) as det_resp:
                                det_data = json.loads(det_resp.read().decode('utf-8')).get('data', {})
                                intro = det_data.get('introText', '')
                                if intro:
                                    desc_text = BeautifulSoup(intro, 'html.parser').get_text(separator=' ').strip()
                                ref_url = det_data.get('jobDetailUrl') or ref_url
                                recruiter = det_data.get('recruiter') or {}
                                # Recruiter email if provided in description or recruiter obj
                                email_match = re.search(r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+', desc_text)
                                if email_match:
                                    contact_email = email_match.group(0)
                        except Exception as det_err:
                            desc_text = f"Full Stack developer role at {company}. Skills: {', '.join(tags)}."

                        job_item = {
                            "JobId": f"hirist_{job_id}",
                            "Title": title,
                            "Company": company,
                            "Location": location,
                            "ReferenceURL": ref_url,
                            "Description": desc_text or f"Job listing for {title} at {company}. Skills required: {', '.join(tags)}",
                            "DatePosted": to_iso_date(created_ms) if created_ms else to_iso_date(date_posted_str),
                            "DatePostedRaw": date_posted_str,
                            "Source": "hirist",
                            "Salary": "Disclosed upon application" if raw.get('hideSal') else f"{raw.get('minSal', '')}-{raw.get('maxSal', '')}",
                            "Experience": exp_str,
                            "Skills": tags,
                            "ContactEmail": contact_email
                        }
                        all_jobs.append(job_item)
                        if len(all_jobs) >= max_jobs:
                            break

                    has_more = data.get('hasMore', False)
                    if not has_more or len(jobs_list) < limit_per_page:
                        break
                    page += 1

            except Exception as req_err:
                print(f"[Hirist Provider] Network/API error on page {page}: {req_err}")
                break

        print(f"[Hirist Provider] Finished extraction. Total raw jobs gathered: {len(all_jobs)}")
        return all_jobs
