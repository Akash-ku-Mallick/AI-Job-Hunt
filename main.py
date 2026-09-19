import os
import json
import sys
import re
import datetime
import time
import argparse
import subprocess
import shutil
from pypdf import PdfReader
from groq_client import get_match_score, generate_tailored_cv, generate_cover_letter
from doc_generator import generate_cv_docx, generate_cv_pdf, generate_cl_docx, generate_cl_pdf

def get_browser_act_path():
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path:
        if os.path.exists(env_path) or shutil.which(env_path):
            return env_path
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

# Load profile config
profile_config = {}
if os.path.exists("profile_config.json"):
    try:
        with open("profile_config.json", "r", encoding="utf-8") as f:
            profile_config = json.load(f)
    except Exception as e:
        print(f"Failed to load profile config: {e}", file=sys.stderr)


# Constants
SHEET_ID = "1PhuLOU0Vrsq3OmyD0o1dVWSAGLPZpIDR80mUHvXij8k"

def extract_pdf_text(pdf_path):
    """
    Extracts text content from a PDF file using pypdf.
    """
    if not os.path.exists(pdf_path):
        print(f"Error: PDF file not found at {pdf_path}", file=sys.stderr)
        sys.exit(1)
        
    try:
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                text += page_text + "\n"
        return text
    except Exception as e:
        print(f"Error reading PDF file: {e}", file=sys.stderr)
        sys.exit(1)

def load_jobs_json(json_path):
    """
    Loads job listings from the scraped JSON file.
    """
    if not os.path.exists(json_path):
        print(f"Error: JSON file not found at {json_path}", file=sys.stderr)
        sys.exit(1)
        
    try:
        with open(json_path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:
        print(f"Error reading JSON file: {e}", file=sys.stderr)
        sys.exit(1)

def sanitize_folder_name(company_name, job_title):
    """
    Sanitizes company name and job title to create a clean, safe folder name.
    """
    combined = f"{company_name}_{job_title}"
    # Remove special characters except alphanumeric, spaces, underscores, and hyphens
    clean = re.sub(r'[^a-zA-Z0-9\s_-]', '', combined)
    # Replace spaces and hyphens with underscores
    clean = re.sub(r'[\s-]+', '_', clean)
    # Remove consecutive underscores
    clean = re.sub(r'_+', '_', clean)
    return clean.strip('_')

def append_to_google_sheet(sheet_id=None, job_title="", company_name="", match_score=0, prep_topics=None, acceptance_chance=0, contact_email="", reference_url="", status="Applied"):
    """
    Appends a new job application row to Google Sheets using gspread.
    Ensures duplicate rows aren't created for the same company/title combo.
    """
    if not sheet_id:
        sheet_id = get_google_sheet_id()

    import gspread
    gc = None

    # 1. Check inline JSON env var
    env_json = os.environ.get("GOOGLE_SHEET_CREDENTIALS_JSON")
    if env_json:
        try:
            creds_data = json.loads(env_json)
            gc = gspread.service_account_from_dict(creds_data)
            print("    -> Using Google credentials from GOOGLE_SHEET_CREDENTIALS_JSON env var")
        except Exception as e:
            print(f"    -> Error parsing GOOGLE_SHEET_CREDENTIALS_JSON: {e}", file=sys.stderr)

    # 2. Check credentials files
    if not gc:
        creds_file = None
        root_dir = os.getcwd()
        env_file_path = os.environ.get("GOOGLE_SHEET_CREDENTIALS_FILE")
        
        candidates = []
        if env_file_path:
            candidates.append(env_file_path)
            candidates.append(os.path.join(root_dir, env_file_path))
        candidates.extend(['service_account.json', 'credentials.json'])

        for cand in candidates:
            if cand and os.path.exists(cand):
                creds_file = cand
                break

        client_secret_file = None
        if not creds_file:
            for name in os.listdir(root_dir):
                if name.startswith("client_secret") and name.endswith(".json"):
                    client_secret_file = os.path.join(root_dir, name)
                    break

        if creds_file:
            try:
                with open(creds_file, 'r') as f:
                    data = json.load(f)
                if data.get("type") == "service_account":
                    print(f"    -> Using Service Account credentials from {os.path.basename(creds_file)}")
                    gc = gspread.service_account(filename=creds_file)
                else:
                    client_secret_file = creds_file
                    creds_file = None
            except Exception as e:
                print(f"    -> Error parsing {os.path.basename(creds_file)}: {e}")

        if not gc and client_secret_file:
            print(f"    -> Using OAuth Client Secret from {os.path.basename(client_secret_file)}")
            authorized_user_path = os.path.join(root_dir, "authorized_user.json")
            gc = gspread.oauth(
                credentials_filename=client_secret_file,
                authorized_user_filename=authorized_user_path
            )

    if not gc:
        raise FileNotFoundError("Google Sheets credentials file (service_account.json, credentials.json, GOOGLE_SHEET_CREDENTIALS_JSON, or client_secret*.json) not found in the workspace root.")

    sh = gc.open_by_key(sheet_id)
    worksheet = sh.get_worksheet(0) # First sheet
    
    # Fetch all existing values
    all_values = worksheet.get_all_values()
    
    # Standard header row if sheet is empty
    headers = [
        "Job Title", 
        "Company Name", 
        "Match Score (%)", 
        "Interview Prep Topics", 
        "Acceptance Chance (%)", 
        "Contact Email",
        "Reference URL",
        "Application Status", 
        "Application Date"
    ]
    
    if not all_values:
        worksheet.append_row(headers)
        all_values = [headers]
        
    header_row = all_values[0]
    
    # Locate Job Title and Company Name columns
    def find_col_idx(col_name, default_idx):
        for idx, col in enumerate(header_row):
            if col.strip().lower() == col_name.lower():
                return idx
        return default_idx
        
    title_idx = find_col_idx("Job Title", 0)
    company_idx = find_col_idx("Company Name", 1)
    
    # Check if entry already exists (case-insensitive check)
    for row in all_values[1:]:
        if len(row) > max(title_idx, company_idx):
            existing_title = row[title_idx].strip().lower()
            existing_company = row[company_idx].strip().lower()
            if existing_title == job_title.strip().lower() and existing_company == company_name.strip().lower():
                print(f"    -> Row already exists for '{job_title}' at '{company_name}' in Google Sheets. Skipping.")
                return False
                
    # Prepare details and append
    today_str = datetime.date.today().strftime('%Y-%m-%d')
    new_row = [
        job_title,
        company_name,
        f"{match_score}%" if not str(match_score).endswith('%') else match_score,
        ", ".join(prep_topics) if isinstance(prep_topics, list) else prep_topics,
        f"{acceptance_chance}%" if not str(acceptance_chance).endswith('%') else acceptance_chance,
        contact_email,
        reference_url,
        status,
        today_str
    ]
    
    worksheet.append_row(new_row, table_range="A1")
    print(f"    -> Added new row to Google Sheets for '{job_title}' at '{company_name}'.")
    return True

def scrape_indeed_jobs(config):
    import urllib.parse
    try:
        role = config.get("role", "")
        location = config.get("location", "")
        
        keywords = urllib.parse.quote(role)
        loc = urllib.parse.quote(location)
        fromage = config.get("fromage", "1")
        radius = config.get("radius", "50")
        
        url = f"https://in.indeed.com/jobs?q={keywords}&l={loc}&fromage={fromage}&radius={radius}&from=searchOnDesktopSerp"
        
        print(f"    -> Prepared Indeed Search URL: {url}")
        print("    -> Dispatching browser-act stealth-extract for Indeed...")
        
        browser_act_path = get_browser_act_path()
        try:
            result = subprocess.run(
                [browser_act_path, "stealth-extract", url, "--content-type", "html"], 
                capture_output=True, text=True, check=False, encoding="utf-8"
            )
            html_content = result.stdout
            
            # Simple CAPTCHA/Anti-bot detection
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
                html_content = result.stdout
                
        except Exception as exec_err:
            print(f"    -> Indeed Scraping failed: {exec_err}")
            return []
            
        try:
            from bs4 import BeautifulSoup
        except ImportError:
            return []
            
        soup = BeautifulSoup(html_content, 'html.parser')
        # Indeed frequently changes classes, but these are common
        job_cards = soup.find_all('div', class_=re.compile(r'job_seen_beacon|tapItem'))
        if not job_cards:
            job_cards = soup.find_all('td', class_=re.compile(r'resultContent'))
            
        scraped_jobs = []
        max_jobs = config.get("maxJobs", 15)
        print(f"    -> Found {len(job_cards)} Indeed job cards. Parsing up to {max_jobs}...")
        
        blacklisted_set = set()
        try:
            from mongo_client import get_db, normalize_company_name
            db = get_db()
            if db is not None:
                blacklisted_docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                blacklisted_set = {doc["normalized_company"] for doc in blacklisted_docs if "normalized_company" in doc}
                print(f"    -> Loaded {len(blacklisted_set)} blacklisted companies from database.")
        except Exception as e:
            print(f"    -> Warning: Could not load blacklisted companies: {e}")

        for card in job_cards[:max_jobs]:
            try:
                title_elem = card.find(['h2', 'span'], class_=re.compile(r'jobTitle'))
                if not title_elem:
                    # fallback
                    title_elem = card.find('a', class_=re.compile(r'jcs-JobTitle'))
                
                company_elem = card.find('span', class_=re.compile(r'companyName'))
                if not company_elem:
                    company_elem = card.find('span', {'data-testid': 'company-name'})
                    
                location_elem = card.find('div', class_=re.compile(r'companyLocation'))
                if not location_elem:
                    location_elem = card.find('div', {'data-testid': 'text-location'})
                    
                link_elem = card.find('a') if card else None
                if title_elem and title_elem.name == 'a':
                    link_elem = title_elem
                elif title_elem:
                    a_tag = title_elem.find('a')
                    if a_tag:
                        link_elem = a_tag
                
                if not title_elem:
                    continue
                    
                title = title_elem.text.strip()
                company = company_elem.text.strip() if company_elem else "Unknown Company"
                
                # Check blacklist
                norm_company = normalize_company_name(company)
                if norm_company in blacklisted_set:
                    print(f"    -> [Blacklisted] Skipping job '{title}' at blacklisted company '{company}'")
                    continue
                    
                job_loc = location_elem.text.strip() if location_elem else location
                
                ref_url = url
                if link_elem and 'href' in link_elem.attrs:
                    href = link_elem['href']
                    if href.startswith('/'):
                        ref_url = "https://in.indeed.com" + href
                    else:
                        ref_url = href
                        
                desc = f"Scraped Indeed Job: {title} at {company}. View full details here: {ref_url}"
                
                folder_name = sanitize_folder_name(company, title)
                if os.path.exists(os.path.join(os.getcwd(), "outputs", folder_name)):
                    print(f"    -> [Skip] Job '{title}' at '{company}' already processed locally.")
                    continue
                
                scraped_jobs.append({
                    "Title": title,
                    "Company": company,
                    "Location": job_loc,
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Description": desc
                })
            except Exception as e:
                continue
                
        print(f"    -> Successfully extracted {len(scraped_jobs)} jobs from Indeed.")
        return scraped_jobs
        
    except Exception as e:
        print(f"    -> Failed Indeed scrape: {e}")
        return []

import threading
from concurrent.futures import ThreadPoolExecutor, as_completed

file_lock = threading.Lock()

def update_frontend_jobs_status(jobs_path, ref_url, status, score=None, error=None, extra_fields=None):
    """Thread-safe update of job status and score in frontend_jobs.json."""
    with file_lock:
        if not os.path.exists(jobs_path):
            return
        try:
            with open(jobs_path, 'r', encoding='utf-8') as f:
                jobs = json.load(f)
            for j in jobs:
                j_url = j.get("ReferenceURL") or j.get("ReferenceUrl") or j.get("url") or j.get("JobId")
                if j_url == ref_url or j.get("JobId") == ref_url:
                    j["Status"] = status
                    if score is not None:
                        j["Score"] = score
                    if error is not None:
                        j["Error"] = str(error)
                    elif status in ["Completed", "Processing"]:
                        j["Error"] = None
                    if extra_fields and isinstance(extra_fields, dict):
                        j.update(extra_fields)
                    break
            with open(jobs_path, 'w', encoding='utf-8') as f:
                json.dump(jobs, f, indent=2, ensure_ascii=False)
        except Exception as e:
            print(f"Warning: Could not update frontend_jobs.json: {e}", file=sys.stderr)

def process_single_job(job, i, total, cv_text, profile_config, llm_model, custom_instructions, min_score, email_config, auto_apply, jobs_path, force_rerun=False):
    """Worker function to process a single job with status tracking and error handling."""
    if os.path.exists(".pipeline_pause"):
        print("    -> Pipeline paused. Waiting for resume signal...", flush=True)
        while os.path.exists(".pipeline_pause"):
            time.sleep(2)
        print("    -> Pipeline resumed.", flush=True)
        
    title = job.get("Title", "Unknown Title")
    company = job.get("Company", "Unknown Company")
    location = job.get("Location", "")
    description = job.get("Description", "")
    contact_email = job.get("ContactEmail", "")
    reference_url = job.get("ReferenceURL") or job.get("ReferenceUrl") or job.get("url") or title
    
    print(f"\n[{i+1}/{total}] Processing: '{title}' at {company}", flush=True)
    
    # Update status to Processing
    try:
        from mongo_client import update_job_status
        update_job_status(reference_url, "Processing")
    except Exception:
        pass
    update_frontend_jobs_status(jobs_path, reference_url, "Processing")
    
    try:
        # A. Evaluate match details (including score, acceptance, prep topics)
        evaluation = get_match_score(cv_text, title, company, description, model=llm_model, custom_instructions=custom_instructions)
        score = evaluation.get("score", 0)
        score_pct = evaluation.get("match_score_pct", score * 10)
        acceptance_chance = evaluation.get("acceptance_chance_pct", 50)
        prep_topics = evaluation.get("interview_prep_topics", ["Technical Deep Dive", "System Architecture", "Behavioral Alignment"])
        reasoning = evaluation.get("reasoning", "No explanation provided.")
        
        print(f"    -> [{title}] Match Score: {score_pct}% (Original: {score}/10)", flush=True)
        print(f"    -> [{title}] Acceptance Chance: {acceptance_chance}%", flush=True)
        print(f"    -> [{title}] Match Reasoning: {reasoning}", flush=True)
        
        # B. Tailor folder name and create folder
        folder_name = sanitize_folder_name(company, title)
        output_dir = os.path.join(os.getcwd(), "outputs", folder_name)
        os.makedirs(output_dir, exist_ok=True)
        
        # C. Generate Tailored CV Content & Cover Letter Content
        cv_docx_path = os.path.join(output_dir, "tailored_cv.docx")
        cv_pdf_path = os.path.join(output_dir, "tailored_cv.pdf")
        cl_docx_path = os.path.join(output_dir, "cover_letter.docx")
        cl_pdf_path = os.path.join(output_dir, "cover_letter.pdf")
        
        files_exist = os.path.exists(cv_docx_path) and os.path.exists(cv_pdf_path) and os.path.exists(cl_docx_path) and os.path.exists(cl_pdf_path)
        
        if files_exist and not force_rerun:
            print(f"    -> [{title}] Tailored files already exist. Skipping LLM document generation.", flush=True)
        else:
            print(f"    -> [{title}] Tailoring CV content...", flush=True)
            tailored_cv_data = generate_tailored_cv(cv_text, title, company, description, profile_config, model=llm_model)
            
            print(f"    -> [{title}] Generating cover letter content...", flush=True)
            tailored_cl_data = generate_cover_letter(cv_text, title, company, description, profile_config, model=llm_model)

            with open(os.path.join(output_dir, "tailored_cv.json"), "w", encoding="utf-8") as f:
                json.dump(tailored_cv_data, f, indent=2, ensure_ascii=False)
            with open(os.path.join(output_dir, "cover_letter.json"), "w", encoding="utf-8") as f:
                json.dump(tailored_cl_data, f, indent=2, ensure_ascii=False)

            print(f"    -> [{title}] Saving tailored CV & Cover Letter files...", flush=True)
            generate_cv_docx(tailored_cv_data, cv_docx_path)
            generate_cv_pdf(tailored_cv_data, cv_pdf_path)
            generate_cl_docx(tailored_cl_data, cl_docx_path, profile_config)
            generate_cl_pdf(tailored_cl_data, cl_pdf_path, profile_config)
        
        # D. Google Sheets integration
        try:
            with file_lock:
                append_to_google_sheet(
                    sheet_id=SHEET_ID,
                    job_title=title,
                    company_name=company,
                    match_score=score_pct,
                    prep_topics=prep_topics,
                    acceptance_chance=acceptance_chance,
                    contact_email=contact_email,
                    reference_url=reference_url
                )
        except Exception as e:
            print(f"    -> [{title}] Google Sheet update note: {e}", file=sys.stderr)
            
        # E. Auto Apply Logic
        if auto_apply and score_pct >= min_score:
            print(f"    -> [{title}] [AUTO-APPLY] Score ({score_pct}%) meets threshold ({min_score}%).")
            if contact_email and email_config and email_config.get("testPassed"):
                try:
                    import smtplib
                    from email.message import EmailMessage
                    
                    msg = EmailMessage()
                    msg['Subject'] = f"Application for {title} - Akash Kumar Mallick"
                    msg['From'] = f"Akash Kumar Mallick <{email_config['email']}>"
                    msg['To'] = contact_email
                    
                    resume_link = profile_config.get("resumeLink", "")
                    cl_text = f"{tailored_cl_data.get('salutation', '')}\n\n" + "\n\n".join(tailored_cl_data.get('paragraphs', [])) + f"\n\n{tailored_cl_data.get('sign_off', '')}"
                    if resume_link:
                        cl_text += f"\n\nMy Resume: {resume_link}"
                    msg.set_content(cl_text)
                    
                    if os.path.exists(cv_pdf_path):
                        with open(cv_pdf_path, 'rb') as f:
                            pdf_data = f.read()
                        msg.add_attachment(pdf_data, maintype='application', subtype='pdf', filename=f"{company.replace(' ', '_')}_Akash_Mallick_CV.pdf")
                        
                    port = int(email_config.get('port', 587))
                    if port == 465:
                        server = smtplib.SMTP_SSL(email_config['host'], port)
                    else:
                        server = smtplib.SMTP(email_config['host'], port)
                        server.starttls()
                        
                    server.login(email_config['email'], email_config['password'])
                    server.send_message(msg)
                    server.quit()
                    print(f"    -> [{title}] [AUTO-APPLY] Email sent successfully.")
                except Exception as e:
                    print(f"    -> [{title}] [AUTO-APPLY] Failed to send email: {e}")
                    
        # Update status to Completed
        extra = {"Score": score_pct}
        try:
            from mongo_client import update_job_status
            update_job_status(reference_url, "Completed", score=score_pct, error=None)
        except Exception:
            pass
        update_frontend_jobs_status(jobs_path, reference_url, "Completed", score=score_pct, error=None, extra_fields=extra)
        
        return {
            "title": title,
            "company": company,
            "location": location,
            "score": score,
            "score_pct": score_pct,
            "reasoning": reasoning,
            "folder": f"outputs/{folder_name}",
            "status": "Completed"
        }
    except Exception as err:
        err_msg = str(err)
        print(f"    -> [{title}] ERROR: Processing failed: {err_msg}", file=sys.stderr)
        try:
            from mongo_client import update_job_status
            update_job_status(reference_url, "Failed", error=err_msg)
        except Exception:
            pass
        update_frontend_jobs_status(jobs_path, reference_url, "Failed", error=err_msg)
        return {
            "title": title,
            "company": company,
            "location": location,
            "score": 0,
            "score_pct": 0,
            "reasoning": f"Failed: {err_msg}",
            "folder": "",
            "status": "Failed",
            "error": err_msg
        }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--auto-apply", action="store_true")
    parser.add_argument("--sources", nargs="+", default=["linkedin"])
    parser.add_argument("--workers", type=int, default=3, help="Number of parallel worker threads")
    parser.add_argument("--job-url", type=str, default=None, help="Target reference URL for single job rerun")
    parser.add_argument("--force-rerun", action="store_true", help="Force rerun evaluation even if already completed")
    args = parser.parse_args()
    
    auto_apply = args.auto_apply
    sources = args.sources
    max_workers = max(1, args.workers)
    target_job_url = args.job_url
    force_rerun = args.force_rerun or (target_job_url is not None)
    
    cv_path = "my_resume.pdf"
    if not os.path.exists(cv_path):
        for alt_path in ["my-cv.pdf", "resume.pdf", "cv.pdf", "master_cv.pdf"]:
            if os.path.exists(alt_path):
                cv_path = alt_path
                break
    jobs_path = "frontend_jobs.json"
    linkedin_config_path = "linkedin_config.json"
    indeed_config_path = "indeed_config.json"
    email_config_path = "email_config.json"
    
    email_config = {}
    if os.path.exists(email_config_path):
        try:
            with open(email_config_path, 'r', encoding='utf-8') as f:
                email_config = json.load(f)
        except Exception:
            pass
    
    # Extract CV text
    print("Extracting text from original CV...")
    cv_text = extract_pdf_text(cv_path)
    print(f"CV text extracted successfully. Characters: {len(cv_text)}")
    
    # Load LinkedIn Config
    linkedin_config = {}
    if os.path.exists(linkedin_config_path):
        try:
            with open(linkedin_config_path, 'r', encoding='utf-8') as f:
                linkedin_config = json.load(f)
        except Exception as e:
            print(f"Failed to load LinkedIn config: {e}")
            
    # Load Indeed Config
    indeed_config = {}
    if os.path.exists(indeed_config_path):
        try:
            with open(indeed_config_path, 'r', encoding='utf-8') as f:
                indeed_config = json.load(f)
        except Exception as e:
            print(f"Failed to load Indeed config: {e}")
            
    profile_config = linkedin_config if linkedin_config else indeed_config
            
    custom_instructions = profile_config.get("customInstructions", "")
    min_score = profile_config.get("minScore", 80)
    llm_model = profile_config.get("llmModel", "llama3.2")
    
    salary_min = profile_config.get("salaryMin", "")
    salary_currency = profile_config.get("salaryCurrency", "USD")
    salary_period = profile_config.get("salaryPeriod", "Yearly")
    if salary_min:
        salary_instruction = f"\nImportant Requirement: The candidate requires a minimum salary of {salary_min} {salary_currency} ({salary_period}). If the job description explicitly lists a salary, evaluate if it meets this minimum threshold. If the currency or period (e.g. monthly vs yearly) in the description differs, perform the conversion to verify."
        custom_instructions += salary_instruction
    
    print("Loading job listings from frontend_jobs.json...")
    
    if not os.path.exists(jobs_path):
        print(f"    -> No jobs found. Please run the Authenticated Scraper first.")
        return
        
    with open(jobs_path, 'r', encoding='utf-8') as f:
        jobs = json.load(f)
        
    if not jobs:
        print("    -> No jobs were loaded. Exiting pipeline.")
        return

    try:
        from mongo_client import sync_jobs_from_json
        synced = sync_jobs_from_json(jobs_path)
        print(f"    -> Synced {synced} jobs into MongoDB collection 'jobs'.")
    except Exception as err:
        pass

    # Filter for single job targeted rerun if --job-url provided
    if target_job_url:
        target_jobs = [
            j for j in jobs 
            if (j.get("ReferenceURL") == target_job_url or j.get("ReferenceUrl") == target_job_url or j.get("url") == target_job_url or j.get("JobId") == target_job_url)
        ]
        if target_jobs:
            jobs = target_jobs
            print(f"Targeted rerun for single job: {target_job_url}")
        else:
            print(f"Warning: Specified job URL '{target_job_url}' not found in frontend_jobs.json. Searching by fallback match...")
            jobs = [j for j in jobs if target_job_url in (j.get("ReferenceURL") or j.get("url") or "")]
            
    total_jobs = len(jobs)
    print(f"Loaded {total_jobs} job listing(s) for evaluation (workers={max_workers}).")
    
    results = []
    print("\nStarting evaluation and document tailoring for job listings...")
    print("=" * 70)
    
    # Execute job processing in parallel
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {
            executor.submit(
                process_single_job,
                job, i, total_jobs, cv_text, profile_config, llm_model, custom_instructions, min_score, email_config, auto_apply, jobs_path, force_rerun
            ): job for i, job in enumerate(jobs)
        }
        
        for future in as_completed(futures):
            try:
                res = future.result()
                if res:
                    results.append(res)
            except Exception as e:
                print(f"Worker exception: {e}", file=sys.stderr)
        
    print("\n" + "=" * 70)
    print("                      EVALUATION & PROCESSING SUMMARY")
    print("=" * 70)
    
    print(f"{'Job Title':<35} | {'Company':<22} | {'Score':<5}")
    print("-" * 70)
    for r in results:
        display_title = r["title"][:32] + "..." if len(r["title"]) > 35 else r["title"]
        display_company = r["company"][:19] + "..." if len(r["company"]) > 22 else r["company"]
        print(f"{display_title:<35} | {display_company:<22} | {r['score']}/10")
        
    print("\n" + "=" * 70)
    print("                  RECOMMENDED MATCHES (SCORE > 6)")
    print("=" * 70)
    
    matches = [r for r in results if r.get("score", 0) > 6]
    if matches:
        for r in matches:
            print(f"* {r['title']} at {r['company']} ({r['location']})")
            print(f"  Score: {r['score_pct']}%")
            print(f"  Output folder: {r['folder']}")
            print(f"  Reason: {r['reasoning']}\n")
    else:
        print("No job matches scored above 6/10.")
    print("=" * 70)

if __name__ == "__main__":
    main()
