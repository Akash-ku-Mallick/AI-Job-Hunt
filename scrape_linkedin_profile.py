import os
import sys
import json
import re
import subprocess
import shutil
import time
import argparse
from bs4 import BeautifulSoup

def get_browser_act_path():
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path:
        if os.path.exists(env_path) or shutil.which(env_path):
            return env_path

    if hasattr(sys, 'prefix') and sys.prefix:
        venv_bin_exe = os.path.join(sys.prefix, "Scripts", "browser-act.exe")
        if os.path.exists(venv_bin_exe):
            return venv_bin_exe
        venv_bin = os.path.join(sys.prefix, "bin", "browser-act")
        if os.path.exists(venv_bin):
            return venv_bin

    path_in_sys = shutil.which("browser-act") or shutil.which("browser-act.exe")
    if path_in_sys:
        return path_in_sys

    home = os.path.expanduser("~")
    local_bin_exe = os.path.join(home, ".local", "bin", "browser-act.exe")
    if os.path.exists(local_bin_exe):
        return local_bin_exe

    local_bin = os.path.join(home, ".local", "bin", "browser-act")
    if os.path.exists(local_bin):
        return local_bin

    npm_cmd = os.path.join(home, "AppData", "Roaming", "npm", "browser-act.cmd")
    if os.path.exists(npm_cmd):
        return npm_cmd

    npm_exe = os.path.join(home, "AppData", "Roaming", "npm", "browser-act.exe")
    if os.path.exists(npm_exe):
        return npm_exe

    return "browser-act"

def run_browser_cmd(args):
    browser_act_path = get_browser_act_path()
    cmd = [browser_act_path] + args
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
        return result
    except Exception as e:
        return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr=str(e))

def get_active_session():
    res = run_browser_cmd(["browser", "list"])
    if res.stdout:
        # Check if there is an active session id
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
    return "linkedin-session"

def main():
    # Force UTF-8 stdout
    sys.stdout.reconfigure(encoding='utf-8')
    
    parser = argparse.ArgumentParser(description="Scrape individual LinkedIn recruiter profile")
    parser.add_argument("--url", required=True, help="LinkedIn profile URL to scrape")
    args = parser.parse_args()
    
    url = args.url
    session_id = "linkedin-session"
    
    # 1. Navigate to profile
    nav_res = run_browser_cmd(["--session", session_id, "navigate", url])
    if nav_res.returncode != 0:
        # Fallback: check if we can list browser first
        browser_id = get_active_session()
        run_browser_cmd(["browser", "open", browser_id, url, "--session", session_id, "--headed"])
    
    # Wait for page load
    time.sleep(4)
    
    # 2. Extract HTML
    get_res = run_browser_cmd(["--session", session_id, "get", "html"])
    html_content = get_res.stdout
    
    if not html_content or len(html_content) < 500:
        print(json.dumps({
            "success": False,
            "error": "Failed to extract page HTML. Make sure your browser session is active."
        }))
        sys.exit(1)
        
    soup = BeautifulSoup(html_content, 'html.parser')
    
    # Parse recruiter name
    name = ""
    name_elem = soup.find(class_=re.compile(r'text-heading-xlarge|pv-top-card-layout__title|profile-top-card-v2-card-name'))
    if name_elem:
        name = name_elem.get_text(strip=True)
    else:
        # General fallback to first h1
        h1 = soup.find('h1')
        if h1:
            name = h1.get_text(strip=True)
            
    # Clean up name if it contains credentials/pronouns
    name = re.sub(r'\s*\([^)]*\)\s*', ' ', name) # Remove (she/her), (he/him), etc.
    name = name.strip()
    
    # Split name into first and last
    first_name = "HR"
    last_name = "Recruiter"
    if name:
        parts = name.split(" ")
        if len(parts) > 0:
            first_name = parts[0]
        if len(parts) > 1:
            last_name = " ".join(parts[1:])
            
    # Parse occupation / headline
    occupation = "HR Recruiter"
    occ_elem = soup.find(class_=re.compile(r'text-body-medium|pv-top-card-layout__headline|profile-top-card-v2-card-headline'))
    if occ_elem:
        occupation = occ_elem.get_text(strip=True)
        
    # Attempt to guess company name from profile headline/experience summary
    company_guess = None
    if occupation:
        # Check if headline contains "at <Company>" or "@ <Company>"
        match = re.search(r'\b(?:at|@)\s+([A-Za-z0-9\s\.\,\-\&]+)', occupation)
        if match:
            company_guess = match.group(1).strip()
            # Clean generic words from guessed company
            company_guess = re.split(r'\b(?:and|with|for|managing|helping)\b', company_guess, flags=re.IGNORECASE)[0].strip()

    # Return structured output
    result = {
        "success": True,
        "firstName": first_name,
        "lastName": last_name,
        "occupation": occupation,
        "company": company_guess
    }
    print(json.dumps(result))

if __name__ == "__main__":
    main()
