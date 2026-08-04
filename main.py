import os
import json
import sys
import re
import datetime
import time
import argparse
import subprocess
from pypdf import PdfReader
from groq_client import get_match_score, generate_tailored_cv, generate_cover_letter
from doc_generator import generate_cv_docx, generate_cv_pdf, generate_cl_docx, generate_cl_pdf

# Load profile config
profile_config = {}
if os.path.exists("profile_config.json"):
    try:
        with open("profile_config.json", "r") as f:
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

def append_to_google_sheet(sheet_id, job_title, company_name, match_score, prep_topics, acceptance_chance, contact_email, reference_url, status="Applied"):
    """
    Appends a new job application row to Google Sheets using gspread.
    Ensures duplicate rows aren't created for the same company/title combo.
    """
    import gspread
    
    # Try finding credentials file
    creds_file = None
    root_dir = os.getcwd()
    for name in ['service_account.json', 'credentials.json']:
        full_path = os.path.join(root_dir, name)
        if os.path.exists(full_path):
            creds_file = full_path
            break

    # Look for client secret file if no service account file exists
    client_secret_file = None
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
                # Treat as OAuth client secret
                client_secret_file = creds_file
                creds_file = None
        except Exception as e:
            print(f"    -> Error parsing {os.path.basename(creds_file)}: {e}")

    if not creds_file and client_secret_file:
        print(f"    -> Using OAuth Client Secret from {os.path.basename(client_secret_file)}")
        authorized_user_path = os.path.join(root_dir, "authorized_user.json")
        gc = gspread.oauth(
            credentials_filename=client_secret_file,
            authorized_user_filename=authorized_user_path
        )
    elif not creds_file:
        raise FileNotFoundError("Google Sheets credentials file (service_account.json, credentials.json, or client_secret*.json) not found in the workspace root.")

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

def scrape_linkedin_jobs(config):
    try:
        role = config.get("role", "")
        location = config.get("location", "")
        work_mode = config.get("workMode", "")
        salary_min = config.get("salaryMin", "")
        salary_currency = config.get("salaryCurrency", "USD")
        salary_period = config.get("salaryPeriod", "Yearly")
        
        keywords = role.replace(" ", "%20")
        loc = location.replace(" ", "%20")
        
        # f_WT values: 1=On-site, 2=Remote, 3=Hybrid
        f_wt = "2"
        if work_mode.lower() == "hybrid":
            f_wt = "3"
        elif work_mode.lower() == "on-site":
            f_wt = "1"
            
        if config.get("customUrl"):
            url = config.get("customUrl")
        else:
            url = f"https://www.linkedin.com/jobs/search?keywords={keywords}&location={loc}&f_WT={f_wt}"
        
        print(f"    -> Prepared Search URL: {url}")
        print(f"    -> Target Minimum Salary: {salary_min} {salary_currency} ({salary_period})")
        print("    -> Dispatching browser-act stealth-extract...")
        
        # 1. Execute scraping command
        # Using full path to avoid WinError 2
        browser_act_path = r"C:\Users\Akash\.local\bin\browser-act.exe"
        try:
            result = subprocess.run(
                [browser_act_path, "stealth-extract", url, "--content-type", "html"], 
                capture_output=True, text=True, check=False, encoding="utf-8"
            )
            if result.returncode != 0:
                err_msg = result.stderr.strip() or result.stdout.strip()
                print(f"    -> Scraping failed (Exit code {result.returncode}). Output:\n{err_msg}")
                return []
            html_content = result.stdout
        except Exception as exec_err:
            print(f"    -> Scraping failed during execution: {exec_err}")
            return []
            
        # 2. Parse HTML
        try:
            from bs4 import BeautifulSoup
        except ImportError:
            print("    -> BeautifulSoup is not installed. Please run 'pip install beautifulsoup4'.")
            return []
            
        soup = BeautifulSoup(html_content, 'html.parser')
        
        # LinkedIn public search results typically use these classes
        job_cards = soup.find_all('div', class_=re.compile(r'base-card|job-search-card'))
        
        scraped_jobs = []
        max_jobs = config.get("maxJobs", 15)
        print(f"    -> Found {len(job_cards)} job cards. Parsing up to {max_jobs}...")
        
        for card in job_cards[:max_jobs]:
            try:
                title_elem = card.find('h3', class_=re.compile(r'base-search-card__title|job-search-card__title'))
                company_elem = card.find('h4', class_=re.compile(r'base-search-card__subtitle|job-search-card__subtitle'))
                location_elem = card.find('span', class_=re.compile(r'job-search-card__location'))
                link_elem = card.find('a', class_=re.compile(r'base-card__full-link|job-search-card__logo-link'))
                
                if not title_elem:
                    continue
                    
                title = title_elem.text.strip()
                company = company_elem.text.strip() if company_elem else "Unknown Company"
                job_loc = location_elem.text.strip() if location_elem else location
                ref_url = link_elem['href'].split('?')[0] if link_elem and 'href' in link_elem.attrs else url
                
                # Duplicate prevention logic: skip if folder already exists in outputs
                folder_name = sanitize_folder_name(company, title)
                if os.path.exists(os.path.join(os.getcwd(), "outputs", folder_name)):
                    print(f"    -> [Skip] Job '{title}' at '{company}' already processed locally.")
                    continue
                
                contact_email = ""
                desc = f"Scraped LinkedIn Job: {title} at {company}. View full details here: {ref_url}"
                
                # Fetch detailed job post to extract email or linkedin handle
                if ref_url and ref_url != url:
                    print(f"    -> Fetching detailed job post to extract contact info for '{title}'...")
                    try:
                        detail_result = subprocess.run(
                            [browser_act_path, "stealth-extract", ref_url, "--content-type", "text"], 
                            capture_output=True, text=True, check=False, encoding="utf-8"
                        )
                        if detail_result.returncode == 0:
                            detailed_text = detail_result.stdout
                            
                            # Attempt to extract email
                            email_match = re.search(r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+', detailed_text)
                            if email_match:
                                contact_email = email_match.group(0)
                                print(f"       Found Email: {contact_email}")
                            else:
                                # Fallback to extracting LinkedIn handle
                                li_match = re.search(r'(?:https?://)?(?:www\.)?linkedin\.com/in/([a-zA-Z0-9-]+)', detailed_text)
                                if li_match:
                                    contact_email = f"LinkedIn: {li_match.group(1)}"
                                    print(f"       Found LinkedIn: {li_match.group(1)}")
                            
                            # Use detailed text for better evaluation if it's long enough
                            if len(detailed_text.strip()) > 100:
                                desc = detailed_text.strip()[:5000] # Cap length to avoid context window issues
                    except Exception as e:
                        print(f"    -> Failed to fetch detailed job post: {e}")
                
                scraped_jobs.append({
                    "Title": title,
                    "Company": company,
                    "Location": job_loc,
                    "ContactEmail": contact_email,
                    "ReferenceURL": ref_url,
                    "Description": desc
                })
            except Exception as parse_err:
                print(f"    -> Failed to parse a job card: {parse_err}")
                continue
                
        print(f"    -> Successfully extracted {len(scraped_jobs)} jobs.")
        return scraped_jobs
        
    except Exception as e:
        print(f"    -> Failed to load LinkedIn config or scrape: {e}")
        return []

def scrape_indeed_jobs(config):
    import urllib.parse
    try:
        role = config.get("role", "")
        location = config.get("location", "")
        
        keywords = urllib.parse.quote(role)
        loc = urllib.parse.quote(location)
        
        url = f"https://in.indeed.com/jobs?q={keywords}&l={loc}"
        
        print(f"    -> Prepared Indeed Search URL: {url}")
        print("    -> Dispatching browser-act stealth-extract for Indeed...")
        
        browser_act_path = r"C:\Users\Akash\.local\bin\browser-act.exe"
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

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--auto-apply", action="store_true")
    parser.add_argument("--sources", nargs="+", default=["linkedin"])
    args = parser.parse_args()
    auto_apply = args.auto_apply
    sources = args.sources
    
    cv_path = "my_resume.pdf"
    jobs_path = "frontend_jobs.json"
    linkedin_config_path = "linkedin_config.json"
    indeed_config_path = "indeed_config.json"
    email_config_path = "email_config.json"
    
    email_config = {}
    if os.path.exists(email_config_path):
        try:
            with open(email_config_path, 'r') as f:
                email_config = json.load(f)
        except Exception:
            pass
    
    # 2. Extract CV text
    print("Extracting text from original CV...")
    cv_text = extract_pdf_text(cv_path)
    print(f"CV text extracted successfully. Characters: {len(cv_text)}")
    
    # Load LinkedIn Config
    linkedin_config = {}
    if os.path.exists(linkedin_config_path):
        try:
            with open(linkedin_config_path, 'r') as f:
                linkedin_config = json.load(f)
        except Exception as e:
            print(f"Failed to load LinkedIn config: {e}")
            
    # Load Indeed Config
    indeed_config = {}
    if os.path.exists(indeed_config_path):
        try:
            with open(indeed_config_path, 'r') as f:
                indeed_config = json.load(f)
        except Exception as e:
            print(f"Failed to load Indeed config: {e}")
            
    # Use LinkedIn config for the profile/LLM defaults if available, otherwise indeed config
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
    
    # 3. Scrape Jobs
    jobs = []
    
    if "linkedin" in sources:
        print("Scraping job listings from LinkedIn...")
        scraped_li = scrape_linkedin_jobs(linkedin_config)
        if scraped_li:
            jobs.extend(scraped_li)
            
    if "indeed" in sources:
        print("Scraping job listings from Indeed...")
        scraped_in = scrape_indeed_jobs(indeed_config)
        if scraped_in:
            jobs.extend(scraped_in)
    
    if not jobs:
        print("    -> No jobs were scraped from any source. Exiting pipeline.")
        return
        
    print(f"Loaded a total of {len(jobs)} job listings.")
    
    # Save the fresh scraped jobs to the JSON file so the frontend dashboard can display them
    try:
        with open(jobs_path, 'w') as f:
            json.dump(jobs, f, indent=2)
    except Exception as e:
        print(f"    -> Failed to save scraped jobs to {jobs_path}: {e}")
    
    results = []
    print("\nStarting evaluation and document tailoring for job listings...")
    print("=" * 70)
    
    for i, job in enumerate(jobs):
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
        reference_url = job.get("ReferenceUrl", "")
        
        print(f"\n[{i+1}/{len(jobs)}] Processing: '{title}' at {company}")
        
        # A. Evaluate match details (including score, acceptance, prep topics)
        evaluation = get_match_score(cv_text, title, company, description, model=llm_model, custom_instructions=custom_instructions)
        score = evaluation.get("score", 0)
        score_pct = evaluation.get("match_score_pct", score * 10)
        acceptance_chance = evaluation.get("acceptance_chance_pct", 50)
        prep_topics = evaluation.get("interview_prep_topics", ["Technical Deep Dive", "System Architecture", "Behavioral Alignment"])
        reasoning = evaluation.get("reasoning", "No explanation provided.")
        
        print(f"    -> Match Score: {score_pct}% (Original: {score}/10)")
        print(f"    -> Acceptance Chance: {acceptance_chance}%")
        print(f"    -> Prep Topics: {', '.join(prep_topics)}")
        print(f"    -> Match Reasoning: {reasoning}")
        
        # B. Tailor folder name and create folder
        folder_name = sanitize_folder_name(company, title)
        output_dir = os.path.join(os.getcwd(), "outputs", folder_name)
        os.makedirs(output_dir, exist_ok=True)
        print(f"    -> Output directory: outputs/{folder_name}")
        
        # C. Generate Tailored CV Content & Cover Letter Content (Skip if already exist)
        cv_docx_path = os.path.join(output_dir, "tailored_cv.docx")
        cv_pdf_path = os.path.join(output_dir, "tailored_cv.pdf")
        cl_docx_path = os.path.join(output_dir, "cover_letter.docx")
        cl_pdf_path = os.path.join(output_dir, "cover_letter.pdf")
        
        files_exist = os.path.exists(cv_docx_path) and os.path.exists(cv_pdf_path) and os.path.exists(cl_docx_path) and os.path.exists(cl_pdf_path)
        
        if files_exist:
            print("    -> Tailored files already exist. Skipping LLM generation and compiling.")
        else:
            print("    -> Tailoring CV content...")
            tailored_cv_data = generate_tailored_cv(cv_text, title, company, description, profile_config, model=llm_model)
            
            print("    -> Generating cover letter content...")
            tailored_cl_data = generate_cover_letter(cv_text, title, company, description, profile_config, model=llm_model)

            
            print("    -> Saving JSON dumps for dashboard...")
            with open(os.path.join(output_dir, "tailored_cv.json"), "w") as f:
                json.dump(tailored_cv_data, f, indent=2)
            with open(os.path.join(output_dir, "cover_letter.json"), "w") as f:
                json.dump(tailored_cl_data, f, indent=2)

            print("    -> Saving tailored CV files...")
            generate_cv_docx(tailored_cv_data, cv_docx_path)
            generate_cv_pdf(tailored_cv_data, cv_pdf_path)
            
            print("    -> Saving cover letter files...")
            generate_cl_docx(tailored_cl_data, cl_docx_path, profile_config)
            generate_cl_pdf(tailored_cl_data, cl_pdf_path, profile_config)
        
        # E. Google Sheets integration
        try:
            print("    -> Updating Google Sheet...")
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
            print("    -> Google Sheet update process completed.")
        except Exception as e:
            # Guidelines: Log failure and continue processing remaining jobs
            print(f"    -> Google Sheet update FAILED: {e}", file=sys.stderr)
            
        # F. Auto Apply Logic
        if auto_apply and score_pct >= min_score:
            print(f"    -> [AUTO-APPLY] Score ({score_pct}%) meets threshold ({min_score}%).")
            if contact_email and email_config and email_config.get("testPassed"):
                print(f"    -> [AUTO-APPLY] Sending email to {contact_email} with tailored cover letter...")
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
                    print(f"    -> [AUTO-APPLY] Email sent successfully.")
                except Exception as e:
                    print(f"    -> [AUTO-APPLY] Failed to send email: {e}")
            elif contact_email:
                print(f"    -> [AUTO-APPLY] Email configuration missing or test not passed. Cannot send email automatically.")
            elif reference_url and "linkedin.com" in reference_url:
                print(f"    -> [AUTO-APPLY] Dispatching browser-act to send LinkedIn message for {reference_url}...")
                try:
                    # e.g., subprocess.run(["browser-act", "--session", "linkedin", "navigate", reference_url])
                    pass
                except Exception as e:
                    print(f"    -> [AUTO-APPLY] LinkedIn auto-apply failed: {e}")
            else:
                print("    -> [AUTO-APPLY] Missing email or LinkedIn URL. Manual apply required.")
        elif auto_apply:
            print(f"    -> [AUTO-APPLY] Score ({score_pct}%) too low. Skipping auto-apply.")
            
        print("    -> Generation complete.")
        
        results.append({
            "title": title,
            "company": company,
            "location": location,
            "score": score,
            "score_pct": score_pct,
            "reasoning": reasoning,
            "folder": f"outputs/{folder_name}"
        })
        print("-" * 70)
        
    # 5. Print final report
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
    
    matches = [r for r in results if r["score"] > 6]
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
