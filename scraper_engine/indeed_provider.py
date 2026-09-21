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
from .base import BaseScraperProvider

DEFAULT_INDEED_GRAPHQL_KEY = "4478d7e8947a5d00ef519267aceb40da79a62388a57366b00e5a0c090533c6fd"
DEFAULT_GRAPHQL_URL = "https://apis.indeed.com/graphql"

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

def fetch_full_job_descriptions(job_keys, api_key=None, graphql_url=None):
    """
    Batches job keys to Indeed's GraphQL endpoint to retrieve complete, original job descriptions.
    """
    if not job_keys:
        return {}
        
    api_key = api_key or DEFAULT_INDEED_GRAPHQL_KEY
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
            description {
              text
            }
          }
        }
      }
    }
    """
    
    descriptions = {}
    chunk_size = 20
    for i in range(0, len(job_keys), chunk_size):
        chunk = job_keys[i:i + chunk_size]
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
                results = data.get("data", {}).get("jobData", {}).get("results", [])
                for r in results:
                    job = r.get("job", {})
                    jk = job.get("key")
                    txt = job.get("description", {}).get("text", "")
                    if jk and txt:
                        descriptions[jk] = txt.strip()
        except Exception as e:
            print(f"[Indeed Provider] GraphQL batch JD fetch notice: {e}")
            
    return descriptions

def fetch_single_indeed_jd(job_key, api_key=None, graphql_url=None):
    """
    Retrieves full job description text for a single Indeed job key via GraphQL.
    """
    res = fetch_full_job_descriptions([job_key], api_key=api_key, graphql_url=graphql_url)
    return res.get(job_key, "")

class IndeedProvider(BaseScraperProvider):
    provider_id = "indeed"
    name = "Indeed Jobs"
    description = "Stealth extraction of job postings from Indeed with full description & canonical link resolution"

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
            
            # Anti-bot / CAPTCHA check
            html_lower = html_content.lower()
            if not html_content.strip() or "hcaptcha" in html_lower or "cloudflare" in html_lower or "verify you are human" in html_lower or "just a moment..." in html_lower:
                print("    -> [ACTION REQUIRED] Anti-bot/CAPTCHA detected on Indeed.")
                print(f"    -> To resolve manually, please open a new terminal and run:")
                print(f"    -> {browser_act_path} browser open")
                print("    -> Navigate to Indeed and solve the CAPTCHA, then click 'Resume Pipeline' on the dashboard.")
                open(".pipeline_pause", "w").close()
                while os.path.exists(".pipeline_pause"):
                    time.sleep(2)
                
                print("    -> Retrying extraction...")
                result = subprocess.run(
                    [browser_act_path, "stealth-extract", url, "--content-type", "html"], 
                    capture_output=True, text=True, check=False, encoding="utf-8"
                )
                html_content = result.stdout or ""
        except Exception as e:
            print(f"[Indeed Provider] Extraction error: {e}")
            return []
            
        blacklisted_set = set()
        try:
            from mongo_client import get_db, normalize_company_name
            db = get_db()
            if db is not None:
                blacklisted_docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                blacklisted_set = {doc["normalized_company"] for doc in blacklisted_docs if "normalized_company" in doc}
        except Exception:
            pass

        scraped_jobs = []
        seen_keys = set()
        
        # 1. Primary Strategy: Extract from window.mosaic.providerData["mosaic-provider-jobcards"]
        pattern = r'window\.mosaic\.providerData\["mosaic-provider-jobcards"\]\s*=\s*({.*?});'
        m = re.search(pattern, html_content, re.DOTALL)
        
        if m:
            try:
                mosaic_data = json.loads(m.group(1))
                api_key = mosaic_data.get("oneGraphApiKey") or DEFAULT_INDEED_GRAPHQL_KEY
                graphql_url = mosaic_data.get("oneGraphUrl") or DEFAULT_GRAPHQL_URL
                results = mosaic_data.get("metaData", {}).get("mosaicProviderJobCardsModel", {}).get("results", [])
                
                raw_jobs_data = []
                job_keys_to_fetch = []
                
                for item in results:
                    if len(raw_jobs_data) >= max_jobs:
                        break
                    
                    jk = item.get("jobkey")
                    if not jk or jk in seen_keys:
                        continue
                        
                    title = item.get("title") or item.get("displayTitle") or ""
                    if not title:
                        continue
                        
                    company = item.get("company") or item.get("truncatedCompany") or "Unknown Company"
                    
                    # Check blacklist
                    try:
                        norm_company = normalize_company_name(company)
                        if norm_company in blacklisted_set:
                            print(f"  -> [Blacklisted] Skipping job '{title}' at '{company}'")
                            continue
                    except Exception:
                        pass
                        
                    seen_keys.add(jk)
                    job_loc = item.get("formattedLocation") or location
                    
                    # Salary extraction
                    salary_text = ""
                    if item.get("salarySnippet") and item["salarySnippet"].get("text"):
                        salary_text = item["salarySnippet"]["text"]
                    elif item.get("extractedSalary"):
                        es = item["extractedSalary"]
                        min_s = es.get("min")
                        max_s = es.get("max")
                        stype = es.get("type", "YEARLY").lower()
                        if min_s and max_s:
                            salary_text = f"{min_s} - {max_s} ({stype})"
                        elif min_s:
                            salary_text = f"From {min_s} ({stype})"
                            
                    date_posted = item.get("formattedRelativeTime") or datetime.utcnow().strftime('%Y-%m-%d')
                    
                    skills = item.get("jobSeekerMatchSummaryModel", {}).get("sortedMatchingEntityDisplayText", [])
                    reqs = [r.get("label") for r in item.get("jobCardRequirementsModel", {}).get("jobOnlyRequirements", []) if r.get("label")]
                    job_types = []
                    for tax in item.get("taxonomyAttributes", []):
                        for attr in tax.get("attributes", []):
                            if attr.get("label"):
                                job_types.append(attr["label"])
                                
                    ref_url = f"https://in.indeed.com/viewjob?jk={jk}"
                    
                    raw_jobs_data.append({
                        "JobId": jk,
                        "Title": title,
                        "Company": company,
                        "Location": job_loc,
                        "ContactEmail": "",
                        "ReferenceURL": ref_url,
                        "Salary": salary_text,
                        "DatePosted": date_posted,
                        "Source": "indeed",
                        "_skills": skills,
                        "_reqs": reqs,
                        "_types": job_types,
                    })
                    job_keys_to_fetch.append(jk)
                    
                print(f"[Indeed Provider] Extracted {len(raw_jobs_data)} structured jobs from mosaic. Fetching complete descriptions...")
                full_descriptions = fetch_full_job_descriptions(job_keys_to_fetch, api_key, graphql_url)
                
                for j in raw_jobs_data:
                    jk = j["JobId"]
                    full_jd = full_descriptions.get(jk, "")
                    
                    parts = []
                    if full_jd:
                        parts.append(full_jd)
                    else:
                        parts.append(f"Position: {j['Title']} at {j['Company']}\nLocation: {j['Location']}")
                        
                    meta_section = []
                    if j["_skills"]:
                        meta_section.append("Skills / Technologies: " + ", ".join(j["_skills"]))
                    if j["_reqs"]:
                        meta_section.append("Requirements: " + ", ".join(j["_reqs"]))
                    if j["_types"]:
                        meta_section.append("Job Type: " + ", ".join(j["_types"]))
                    if j["Salary"]:
                        meta_section.append("Compensation: " + j["Salary"])
                        
                    if meta_section:
                        parts.append("\nKey Details:\n" + "\n".join(f"- {m}" for m in meta_section))
                        
                    j["Description"] = "\n\n".join(parts)
                    del j["_skills"]
                    del j["_reqs"]
                    del j["_types"]
                    scraped_jobs.append(j)
                    print(f"  -> [Indeed] Scraped: {j['Title']} at {j['Company']} (Canonical: {j['ReferenceURL']})")
                    
            except Exception as e:
                print(f"[Indeed Provider] Error processing mosaic JSON: {e}")
                
        # 2. Fallback Strategy: DOM Parsing
        if not scraped_jobs:
            soup = BeautifulSoup(html_content, 'html.parser')
            job_cards = soup.find_all('div', class_=re.compile(r'job_seen_beacon|tapItem'))
            if not job_cards:
                job_cards = soup.find_all('td', class_=re.compile(r'resultContent'))
                
            print(f"[Indeed Provider] Mosaic not found; fallback to DOM parsing {len(job_cards)} job cards...")
            
            raw_dom_jobs = []
            dom_keys_to_fetch = []
            
            for card in job_cards:
                if len(raw_dom_jobs) >= max_jobs:
                    break
                try:
                    title_elem = card.find(['h2', 'span'], class_=re.compile(r'jobTitle')) or card.find('a', class_=re.compile(r'jcs-JobTitle'))
                    if not title_elem:
                        continue
                        
                    title = title_elem.get_text(strip=True)
                    company_elem = card.find('span', class_=re.compile(r'companyName')) or card.find('span', {'data-testid': 'company-name'})
                    company = company_elem.get_text(strip=True) if company_elem else "Unknown Company"
                    
                    try:
                        norm_company = normalize_company_name(company)
                        if norm_company in blacklisted_set:
                            print(f"  -> [Blacklisted] Skipping job '{title}' at '{company}'")
                            continue
                    except Exception:
                        pass
                        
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
                        ref_url = f"https://in.indeed.com/viewjob?jk={job_id}"
                    else:
                        job_id = f"indeed_{len(raw_dom_jobs)+1}"
                        title_link = card.find('a', class_=re.compile(r'jcs-JobTitle')) or card.find('a', href=re.compile(r'/rc/clk|/viewjob'))
                        if title_link and title_link.get('href'):
                            h = title_link['href']
                            ref_url = ("https://in.indeed.com" + h) if h.startswith('/') else h
                        else:
                            ref_url = "https://in.indeed.com"
                            
                    if job_id in seen_keys:
                        continue
                    seen_keys.add(job_id)
                    
                    salary_elem = card.find(class_=re.compile(r'salary-snippet|attribute_snippet'))
                    salary_text = salary_elem.get_text(strip=True) if salary_elem else ""
                    
                    date_elem = card.find(class_=re.compile(r'date|myJobsState'))
                    date_posted = date_elem.get_text(strip=True) if date_elem else datetime.utcnow().strftime('%Y-%m-%d')
                    
                    # Clean snippet text
                    card_copy = BeautifulSoup(str(card), 'html.parser')
                    for s in card_copy.find_all(['style', 'script']):
                        s.decompose()
                    snippet_elem = card_copy.find(class_=re.compile(r'underShelfFooter|jobCardShelfContainer|job-snippet'))
                    snippet = snippet_elem.get_text(separator=' ', strip=True) if snippet_elem else ""
                    
                    raw_dom_jobs.append({
                        "JobId": job_id,
                        "Title": title,
                        "Company": company,
                        "Location": job_loc,
                        "ContactEmail": "",
                        "ReferenceURL": ref_url,
                        "Salary": salary_text,
                        "DatePosted": date_posted,
                        "Source": "indeed",
                        "_snippet": snippet
                    })
                    if not job_id.startswith("indeed_"):
                        dom_keys_to_fetch.append(job_id)
                except Exception:
                    continue
                    
            if dom_keys_to_fetch:
                full_descriptions = fetch_full_job_descriptions(dom_keys_to_fetch, DEFAULT_INDEED_GRAPHQL_KEY, DEFAULT_GRAPHQL_URL)
            else:
                full_descriptions = {}
                
            for j in raw_dom_jobs:
                jk = j["JobId"]
                full_jd = full_descriptions.get(jk, "")
                snippet = j["_snippet"]
                
                if full_jd:
                    j["Description"] = full_jd
                else:
                    desc_parts = [f"Position: {j['Title']} at {j['Company']}\nLocation: {j['Location']}"]
                    if j["Salary"]:
                        desc_parts.append(f"Compensation: {j['Salary']}")
                    if snippet:
                        desc_parts.append(f"Overview: {snippet}")
                    j["Description"] = "\n\n".join(desc_parts)
                    
                del j["_snippet"]
                scraped_jobs.append(j)
                print(f"  -> [Indeed DOM] Scraped: {j['Title']} at {j['Company']} (Canonical: {j['ReferenceURL']})")

        print(f"[Indeed Provider] Completed scraping. Extracted {len(scraped_jobs)} validated jobs.")
        return scraped_jobs
