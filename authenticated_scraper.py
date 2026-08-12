import os
import json
import time
import subprocess
import random
from bs4 import BeautifulSoup
import re
import shutil
import sys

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
        url = config.get("customUrl")
        print("Using Custom Search URL from configuration.")
    else:
        url = f"https://www.linkedin.com/jobs/search/?keywords={keywords}&location={loc}&f_WT={f_wt}"
    print(f"Target URL: {url}")
    
    session_id = "linkedin-session"
    
    browser_id = get_or_create_browser()
    if not browser_id:
        print("\n[CRITICAL ERROR] Failed to acquire a browser ID. Ensure browser-act is correctly installed and available in PATH.")
        sys.exit(1)
        
    # 1. Open browser session and Navigate
    print(f"\n[Step 1 & 2] Initializing persistent browser session (ID: {browser_id}) and navigating to {url}")
    run_browser_cmd(["browser", "open", browser_id, url, "--session", session_id, "--headed"])
    
    # Wait for page load and humanize behavior
    print("Allowing page to fully render and bypass simple bot checks...")
    safe_delay(8, 12)
    
    all_scraped_jobs = []
    page = 1
    max_pages = 10 # Safety limit
    
    while page <= max_pages:
        print(f"\n--- Scraping Page {page} ---")
        
        # 3. Scroll to load dynamic content
        print("\n[Step 3] Emulating human scrolling...")
        for i in range(3):
            print(f"Scroll {i+1}/3")
            run_browser_cmd(["--session", session_id, "scroll", "down", "--amount", "1000"])
            safe_delay(2, 4)
            
        # 4. Get HTML
        print("\n[Step 4] Extracting page HTML...")
        res = run_browser_cmd(["--session", session_id, "get", "html"])
        html_content = res.stdout
        
        if not html_content or len(html_content) < 1000:
            print("Failed to extract meaningful HTML on this page.")
            break
            
        # 5. Parse jobs
        print("\n[Step 5] Parsing authenticated job feed...")
        soup = BeautifulSoup(html_content, 'html.parser')
        
        job_cards = soup.find_all('div', class_=re.compile(r'job-card-container|jobs-search-results__list-item'))
        
        if not job_cards:
            print("Warning: Could not find authenticated job classes, attempting fallback to public classes...")
            job_cards = soup.find_all('div', class_=re.compile(r'base-card|job-search-card'))
            
        print(f"Found {len(job_cards)} job cards on page {page}.")
        
        page_scraped_jobs = []
        for card in job_cards:
            title_elem = card.find(class_=re.compile(r'job-card-list__title|base-search-card__title|job-card-container__title|artdeco-entity-lockup__title'))
            company_elem = card.find(class_=re.compile(r'job-card-container__primary-description|base-search-card__subtitle|artdeco-entity-lockup__subtitle'))
            
            if not title_elem:
                continue
                
            title = title_elem.text.strip()
            company = company_elem.text.strip() if company_elem else "Unknown Company"
            
            link_elem = card.find('a', href=True)
            ref_url = link_elem['href'].split('?')[0] if link_elem else url
            if ref_url.startswith('/'):
                ref_url = f"https://www.linkedin.com{ref_url}"
                
            # Avoid duplicates if jobs appear across pages
            if not any(j["ReferenceURL"] == ref_url for j in all_scraped_jobs):
                page_scraped_jobs.append({
                    "Title": title,
                    "Company": company,
                    "Location": location, 
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Description": f"Scraped LinkedIn Job: {title} at {company}. View full details here: {ref_url}"
                })
                
        all_scraped_jobs.extend(page_scraped_jobs)
        print(f"Successfully extracted {len(page_scraped_jobs)} new jobs from page {page}.")
        
        # Stop pagination if we found 0 job cards on this page (likely reached the end or blocked)
        if len(job_cards) == 0:
            print("No job cards found on this page. Stopping pagination to prevent infinite loops.")
            break
            
        # Check for Next Button
        next_btn = soup.find('button', attrs={'data-testid': 'pagination-controls-next-button-visible'})
        if not next_btn:
            # Fallback for alternative classes/aria-labels if needed
            next_btn = soup.find('button', attrs={'aria-label': re.compile(r'Next|next', re.I)})
            
        # Button is considered disabled if it has 'disabled' attribute or 'aria-disabled="true"'
        is_disabled = next_btn and (next_btn.has_attr('disabled') or next_btn.get('aria-disabled') == 'true')
        
        if next_btn and not is_disabled:
            print(f"\n[Step 6] Navigating to next page...")
            # We must use the browser-act click command with the selector
            run_browser_cmd(["--session", session_id, "click", "--selector", "button[data-testid='pagination-controls-next-button-visible'], button[aria-label='Next'], button[aria-label='next']"])
            safe_delay(6, 10)
            page += 1
        else:
            print("\nNo 'Next' button found or it is disabled. Reached the end of pagination.")
            break
            
    print(f"\nFinished scraping. Total jobs extracted across all pages: {len(all_scraped_jobs)}")
    
    if all_scraped_jobs:
        jobs_path = "frontend_jobs.json"
        with open(jobs_path, 'w') as f:
            json.dump(all_scraped_jobs, f, indent=2)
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
