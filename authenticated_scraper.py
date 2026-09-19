import os
import json
import time
import subprocess
import random
from bs4 import BeautifulSoup
import re
import shutil
import sys

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: name.lower().strip()

def get_browser_act_path():
    # 1. Check environment variable override
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path:
        if os.path.exists(env_path) or shutil.which(env_path):
            return env_path

    # 2. Check virtual environment bin/Scripts directory
    if hasattr(sys, 'prefix') and sys.prefix:
        venv_bin_exe = os.path.join(sys.prefix, "Scripts", "browser-act.exe")
        if os.path.exists(venv_bin_exe):
            return venv_bin_exe
        venv_bin = os.path.join(sys.prefix, "bin", "browser-act")
        if os.path.exists(venv_bin):
            return venv_bin

    # 3. Check system PATH
    path_in_sys = shutil.which("browser-act") or shutil.which("browser-act.exe")
    if path_in_sys:
        return path_in_sys

    # 4. Check user home .local/bin
    home = os.path.expanduser("~")
    local_bin_exe = os.path.join(home, ".local", "bin", "browser-act.exe")
    if os.path.exists(local_bin_exe):
        return local_bin_exe

    local_bin = os.path.join(home, ".local", "bin", "browser-act")
    if os.path.exists(local_bin):
        return local_bin

    # 5. Check common npm global paths
    npm_cmd = os.path.join(home, "AppData", "Roaming", "npm", "browser-act.cmd")
    if os.path.exists(npm_cmd):
        return npm_cmd

    npm_exe = os.path.join(home, "AppData", "Roaming", "npm", "browser-act.exe")
    if os.path.exists(npm_exe):
        return npm_exe

    # 6. Default fallback
    return "browser-act"

def run_browser_cmd(args):
    browser_act_path = get_browser_act_path()
    cmd = [browser_act_path] + args
    print(f"Running: {' '.join(cmd)}")
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
        if result.returncode != 0:
            print(f"Warning: Command returned exit code {result.returncode}")
            if result.stdout and result.stdout.strip():
                print(f"Stdout: {result.stdout.strip()}")
            if result.stderr and result.stderr.strip():
                print(f"Stderr: {result.stderr.strip()}")
        return result
    except FileNotFoundError:
        print(f"\n[ERROR] 'browser-act' executable was not found on your system (attempted: '{browser_act_path}').")
        print("To install browser-act CLI, run one of the following commands in your terminal:")
        print("  - via uv:  uv tool install browser-act-cli --python 3.12")
        print("  - via npm: npm install -g browser-act")
        print("Or set the BROWSER_ACT_PATH environment variable to point to your browser-act.exe.\n")
        return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr="browser-act executable not found")

def safe_delay(min_sec=3, max_sec=8):
    delay = random.uniform(min_sec, max_sec)
    print(f"Waiting for {delay:.2f} seconds...")
    time.sleep(delay)

def sync_browser_act_skill():
    """Syncs .agents/skills/browser-act/SKILL.md with browser-act get-skills main to resolve blocking skill errors."""
    try:
        res = run_browser_cmd(["get-skills", "main"])
        if res.stdout and ("---" in res.stdout or "name: browser-act" in res.stdout):
            skill_dir = os.path.join(os.path.dirname(__file__), ".agents", "skills", "browser-act")
            os.makedirs(skill_dir, exist_ok=True)
            skill_file = os.path.join(skill_dir, "SKILL.md")
            with open(skill_file, "w", encoding="utf-8") as f:
                f.write(res.stdout)
            print("Successfully auto-synced browser-act SKILL.md handshake file.")
            run_browser_cmd(["get-skills", "core", "--skill-version", "2.0.2"])
    except Exception as e:
        print(f"Warning: Could not auto-sync browser-act skill file: {e}")

def get_or_create_browser():
    res = run_browser_cmd(["browser", "list"])
    if "[BLOCKING]" in res.stdout or res.returncode != 0:
        print("Skill version incompatibility detected. Auto-syncing browser-act SKILL.md...")
        sync_browser_act_skill()
        res = run_browser_cmd(["browser", "list"])

    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    print("No active browser profile found. Creating a local chrome-direct profile...")
    res = run_browser_cmd(["browser", "create", "--type", "chrome-direct", "--name", "linkedin-scraper", "--desc", "Auto-generated for AI Job Hunt", "--objective", "Job Scraping"])
    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    print("Warning: Failed to create chrome-direct profile. Attempting fallback profile creation with '--type chrome'...")
    res = run_browser_cmd(["browser", "create", "--type", "chrome", "--name", "linkedin-scraper-fallback", "--desc", "Auto-generated for AI Job Hunt", "--objective", "Job Scraping"])
    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    return None

def fetch_full_description(session_id, view_url):
    """Navigates to direct job view URL https://www.linkedin.com/jobs/view/<JOB_ID>/ and extracts full job description text."""
    try:
        print(f"  -> Navigating to direct view URL: {view_url}")
        run_browser_cmd(["--session", session_id, "navigate", view_url])
        safe_delay(3, 4)
        res = run_browser_cmd(["--session", session_id, "get", "html"])
        if res.stdout:
            soup = BeautifulSoup(res.stdout, 'html.parser')
            desc_container = soup.find(class_=re.compile(r'jobs-description__content|jobs-box__html-content|description__text|show-more-less-html__markup|jobs-description'))
            if desc_container:
                text = desc_container.get_text(separator="\n", strip=True)
                if len(text) > 50:
                    return text
    except Exception as e:
        print(f"  -> Warning: Could not fetch description for {view_url}: {e}")
    return None

def main():
    # Force unbuffered output for real-time logs
    sys.stdout.reconfigure(line_buffering=True)
    
    print("Starting Authenticated Scraper Module...")
    config_path = "linkedin_config.json"
    
    if not os.path.exists(config_path):
        print("Config file not found. Exiting.")
        sys.exit(1)
        
    with open(config_path, 'r') as f:
        config = json.load(f)
        
    role = config.get("role", "")
    location = config.get("location", "")
    work_mode = config.get("workMode", "")
    
    keywords = role.replace(" ", "%20")
    loc = location.replace(" ", "%20")
    
    f_wt = "2"
    if work_mode.lower() == "hybrid":
        f_wt = "3"
    elif work_mode.lower() == "on-site":
        f_wt = "1"
        
    if config.get("customUrl"):
        raw_url = config.get("customUrl")
        if "f_TPR=" not in raw_url:
            sep = "&" if "?" in raw_url else "?"
            raw_url += f"{sep}f_TPR=r86400"
        print("Using Custom Search URL from configuration.")
    else:
        raw_url = f"https://www.linkedin.com/jobs/search/?keywords={keywords}&location={loc}&f_WT={f_wt}&f_TPR=r86400"
    
    # Strip any existing start parameter to manage pagination explicitly
    base_url = re.sub(r'[&?]start=\d+', '', raw_url)
    print(f"Base Target URL: {base_url}")
    
    session_id = "linkedin-session"
    
    browser_id = get_or_create_browser()
    if not browser_id:
        print("\n[CRITICAL ERROR] Failed to acquire a browser ID. Ensure browser-act is correctly installed and available in PATH.")
        sys.exit(1)
        
    start_url = f"{base_url}&start=0" if "?" in base_url else f"{base_url}?start=0"
    print(f"\n[Step 1] Initializing browser session (ID: {browser_id}) and opening {start_url}")
    run_browser_cmd(["browser", "open", browser_id, start_url, "--session", session_id, "--headed"])
    safe_delay(6, 8)
    
    all_scraped_jobs = []
    page = 1
    max_pages = 5 # Production safety cap
    
    while page <= max_pages:
        start_val = (page - 1) * 25
        sep = "&" if "?" in base_url else "?"
        page_url = f"{base_url}{sep}start={start_val}"
        
        print(f"\n=========================================")
        print(f"--- Scraping Page {page} (start={start_val}) ---")
        print(f"=========================================")
        
        if page > 1:
            print(f"Navigating to Page {page} URL: {page_url}")
            run_browser_cmd(["--session", session_id, "navigate", page_url])
            safe_delay(5, 7)
            
        # 1. Scroll container using JS eval
        print("\n[Step 2] Scrolling job list container...")
        for _ in range(3):
            run_browser_cmd(["--session", session_id, "eval", 
                "(() => { const el = document.querySelector('.scaffold-layout__list, .jobs-search-results-list, div.jobs-search-results-list__list'); if (el) { el.scrollBy(0, 800); } })()"])
            safe_delay(1.5, 2.5)
            
        # 2. Get HTML
        print("\n[Step 3] Extracting page HTML...")
        res = run_browser_cmd(["--session", session_id, "get", "html"])
        html_content = res.stdout
        
        if not html_content or len(html_content) < 1000:
            print("Failed to extract meaningful HTML on this page.")
            break
            
        # 3. Parse jobs using data-job-id and robust containers
        print("\n[Step 4] Parsing job cards via data-job-id and structural containers...")
        soup = BeautifulSoup(html_content, 'html.parser')
        
        raw_cards = soup.find_all(lambda tag: tag.has_attr('data-job-id') or tag.has_attr('data-occludable-job-id'))
        
        if not raw_cards:
            raw_cards = soup.find_all('div', class_=re.compile(r'job-card-container|jobs-search-results__list-item|scaffold-layout__list-item'))
            
        if not raw_cards:
            print("Warning: Could not find authenticated job elements, trying public fallbacks...")
            raw_cards = soup.find_all('div', class_=re.compile(r'base-card|job-search-card'))
            
        print(f"Found {len(raw_cards)} card elements on page {page}.")
        
        page_scraped_jobs = []
        seen_job_ids_on_page = set()
        
        blacklisted_set = set()
        try:
            db = get_db()
            if db is not None:
                blacklisted_docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                blacklisted_set = {doc["normalized_company"] for doc in blacklisted_docs if "normalized_company" in doc}
                print(f"Loaded {len(blacklisted_set)} blacklisted companies from database.")
        except Exception as e:
            print(f"Warning: Could not load blacklisted companies: {e}")

        for card in raw_cards:
            job_id = card.get('data-job-id') or card.get('data-occludable-job-id')
            if not job_id:
                link_elem = card.find('a', href=True)
                if link_elem:
                    match = re.search(r'/view/(\d+)', link_elem['href']) or re.search(r'currentJobId=(\d+)', link_elem['href'])
                    if match:
                        job_id = match.group(1)
                        
            if job_id and job_id in seen_job_ids_on_page:
                continue
            if job_id:
                seen_job_ids_on_page.add(job_id)
                
            title_elem = card.find(class_=re.compile(r'job-card-list__title|base-search-card__title|job-card-container__title|artdeco-entity-lockup__title'))
            company_elem = card.find(class_=re.compile(r'job-card-container__primary-description|base-search-card__subtitle|artdeco-entity-lockup__subtitle'))
            
            if not title_elem:
                continue
                
            title = title_elem.get_text(strip=True)
            title = re.sub(r'with verification.*', '', title, flags=re.IGNORECASE).strip()
            
            company = company_elem.get_text(strip=True) if company_elem else "Unknown Company"
            norm_company = normalize_company_name(company)
            if norm_company in blacklisted_set:
                print(f"  -> Skipping blacklisted company: '{company}' (Job: '{title}')")
                continue
            
            if job_id:
                ref_url = f"https://www.linkedin.com/jobs/view/{job_id}/"
            else:
                link_elem = card.find('a', href=True)
                ref_url = link_elem['href'].split('?')[0] if link_elem else page_url
                if ref_url.startswith('/'):
                    ref_url = f"https://www.linkedin.com{ref_url}"
                    
            if not any(j["ReferenceURL"] == ref_url for j in all_scraped_jobs):
                page_scraped_jobs.append({
                    "JobId": job_id,
                    "Title": title,
                    "Company": company,
                    "Location": location, 
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Description": f"Scraped LinkedIn Job: {title} at {company}. Direct URL: {ref_url}"
                })
                
        print(f"Extracted {len(page_scraped_jobs)} distinct jobs on page {page}.")
        
        if len(page_scraped_jobs) == 0:
            print("No new jobs found on this page. Reached end of results.")
            break
            
        # 4. Extract full descriptions (Try desktop card click first, fallback to direct URL navigation)
        print(f"\n[Step 5] Extracting full job descriptions for {len(page_scraped_jobs)} jobs...")
        for job in page_scraped_jobs:
            job_id = job.get("JobId")
            got_desc = False
            if job_id:
                # Try clicking card element to populate desktop detail pane
                click_res = run_browser_cmd(["--session", session_id, "click", "--selector", f"div[data-job-id='{job_id}'], li[data-occludable-job-id='{job_id}'], div[data-job-id='{job_id}'] a"])
                if click_res.returncode == 0:
                    safe_delay(1.5, 2.5)
                    detail_res = run_browser_cmd(["--session", session_id, "get", "html", "--selector", ".scaffold-layout__detail, .jobs-search__job-details, .jobs-description__content"])
                    if detail_res.stdout:
                        detail_soup = BeautifulSoup(detail_res.stdout, 'html.parser')
                        text = detail_soup.get_text(separator="\n", strip=True)
                        if len(text) > 50:
                            job["Description"] = text
                            got_desc = True
                            print(f"  -> Extracted description via card click: '{job['Title']}' ({len(text)} chars)")
            
            if not got_desc:
                full_desc = fetch_full_description(session_id, job["ReferenceURL"])
                if full_desc:
                    job["Description"] = full_desc
                    print(f"  -> Extracted description via direct URL: '{job['Title']}' ({len(full_desc)} chars)")
                else:
                    print(f"  -> Used fallback summary for job: {job['Title']}")
                
        all_scraped_jobs.extend(page_scraped_jobs)
        
        # Save incrementally after each page so main.py and dashboard can read jobs immediately
        jobs_path = "frontend_jobs.json"
        with open(jobs_path, 'w', encoding='utf-8') as f:
            json.dump(all_scraped_jobs, f, indent=2, ensure_ascii=False)
        print(f"  -> Incremental save: {len(all_scraped_jobs)} jobs written to {jobs_path}")
        
        page += 1
        
    print(f"\nFinished scraping. Total jobs extracted with full descriptions across all pages: {len(all_scraped_jobs)}")
    
    if all_scraped_jobs:
        jobs_path = "frontend_jobs.json"
        with open(jobs_path, 'w', encoding='utf-8') as f:
            json.dump(all_scraped_jobs, f, indent=2, ensure_ascii=False)
        print(f"Saved to {jobs_path}")
        try:
            from mongo_client import sync_jobs_from_json
            synced_count = sync_jobs_from_json(jobs_path)
            print(f"Synced {synced_count} scraped jobs to MongoDB 'jobs' collection.")
        except Exception as err:
            print(f"Warning: Could not sync scraped jobs to MongoDB: {err}")
        print("Ready for evaluation pipeline!")
    else:
        print("No jobs were extracted. Consider adjusting your search parameters.")

if __name__ == "__main__":
    main()
