import os
import sys
import json
import re
import argparse
import subprocess
from datetime import datetime
from bs4 import BeautifulSoup
import requests
from pypdf import PdfReader

# Add root folder to sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

try:
    import mongo_client
    from mongo_client import get_db, normalize_company_name
except ImportError:
    mongo_client = None

try:
    import groq_client
except ImportError:
    groq_client = None

def extract_pdf_text(pdf_path):
    if not os.path.exists(pdf_path):
        return ""
    try:
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                text += page_text + "\n"
        return text
    except Exception as e:
        print(f"Error reading PDF: {e}", file=sys.stderr)
        return ""

def get_candidate_cv():
    for name in ["my_resume.pdf", "my-cv.pdf", "resume.pdf", "cv.pdf", "master_cv.pdf"]:
        if os.path.exists(name):
            return extract_pdf_text(name)
    return ""

def run_browser_cmd(args):
    # Retrieve browser-act path from authenticated_scraper if possible
    browser_act_path = "browser-act"
    try:
        from authenticated_scraper import get_browser_act_path
        browser_act_path = get_browser_act_path()
    except Exception:
        pass
    
    cmd = [browser_act_path] + args
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
        return result
    except Exception as e:
        # Fallback to direct path or simple call
        try:
            result = subprocess.run(["browser-act"] + args, capture_output=True, text=True, encoding="utf-8")
            return result
        except Exception:
            return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr=str(e))

def get_or_create_browser():
    res = run_browser_cmd(["browser", "list"])
    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    res = run_browser_cmd(["browser", "create", "--type", "chrome-direct", "--name", "jd-automation-browser", "--desc", "Browser profile for JD automation"])
    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    return None

def scrape_url(url):
    """Scrapes a URL using browser-act stealth-extract, with requests fallback and headed browser fallback."""
    # 1. Try browser-act stealth-extract first
    try:
        res = run_browser_cmd(["stealth-extract", url, "--content-type", "text"])
        if res.returncode == 0 and res.stdout and len(res.stdout.strip()) > 150:
            return res.stdout.strip()
    except Exception:
        pass
    
    # 2. Fallback to requests and BeautifulSoup
    fallback_err = ""
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        resp = requests.get(url, headers=headers, timeout=12)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, 'html.parser')
        
        # Remove script and style elements
        for script in soup(["script", "style"]):
            script.decompose()
            
        text = soup.get_text(separator="\n")
        # Clean up whitespace
        lines = (line.strip() for line in text.splitlines())
        chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
        text_clean = "\n".join(chunk for chunk in chunks if chunk)
        if len(text_clean.strip()) > 150:
            return text_clean.strip()
    except Exception as e:
        fallback_err = str(e)

    # 3. Headed Browser Session Fallback (solves Cloudflare / protected sites like Indeed/LinkedIn)
    try:
        browser_id = get_or_create_browser()
        if browser_id:
            session_id = "jd-scraper-session"
            run_browser_cmd(["browser", "open", browser_id, url, "--session", session_id, "--headed"])
            import time
            time.sleep(6) # Wait for page load and any automatic Turnstile pass
            
            # Fetch page markdown
            res = run_browser_cmd(["--session", session_id, "get", "markdown"])
            
            # Close the session to release the CDP lock
            run_browser_cmd(["session", "close", session_id])
            
            if res.returncode == 0 and res.stdout and len(res.stdout.strip()) > 150:
                return res.stdout.strip()
    except Exception as e:
        pass

    raise Exception(f"Failed to scrape URL with both browser-act and fallbacks. Error: {fallback_err}")

def parse_jd_with_llm(jd_text, model="llama3.2"):
    """Uses Ollama to parse job description details from raw text."""
    system_prompt = (
        "You are an expert technical recruiter analyzing job descriptions. "
        "Your task is to extract job details in JSON format.\n"
        "You must output ONLY a valid JSON object with the following keys:\n"
        "- \"Title\": The job title (string)\n"
        "- \"Company\": The company name (string)\n"
        "- \"Location\": The job location (string, default to 'Unknown')\n"
        "- \"Description\": A cleaned-up, structured version of the core job description and requirements (string)\n"
        "- \"ContactEmail\": A single contact email address (string, or empty string if none found)\n"
        "Do not include any extra text, markdown formatting blocks (like ```json), or explanations outside of the JSON."
    )
    
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Extract details from this text:\n\n{jd_text[:8000]}"}
        ],
        "format": "json",
        "stream": False,
        "options": {
            "temperature": 0.0
        }
    }
    
    try:
        OLLAMA_URL = "http://localhost:11434/api/chat"
        response = requests.post(OLLAMA_URL, json=payload, timeout=45)
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "").strip()
        return json.loads(content)
    except Exception as e:
        raise Exception(f"Failed to call local Ollama model '{model}' to parse JD: {str(e)}")

def make_serializable(obj):
    if isinstance(obj, dict):
        return {k: make_serializable(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [make_serializable(x) for x in obj]
    elif isinstance(obj, datetime):
        return obj.isoformat()
    return obj

def main():
    parser = argparse.ArgumentParser(description="JD to Apply Automation Parser")
    parser.add_argument("--url", type=str, default=None, help="URL of the Job Description")
    parser.add_argument("--text", type=str, default=None, help="Raw pasted Job Description text")
    args = parser.parse_args()

    if not args.url and not args.text:
        print(json.dumps({"success": False, "error": "Either --url or --text must be provided."}))
        sys.exit(1)

    try:
        jd_text = ""
        ref_url = args.url or ""
        
        # Step 1: Scrape if URL is provided
        if args.url:
            jd_text = scrape_url(args.url)
        else:
            jd_text = args.text

        if not jd_text or len(jd_text.strip()) < 20:
            print(json.dumps({"success": False, "error": "Job description content is too short or could not be retrieved."}))
            sys.exit(1)

        # Step 2: Load LLM model config
        model = "llama3.2"
        if os.path.exists("linkedin_config.json"):
            try:
                with open("linkedin_config.json", "r", encoding="utf-8") as f:
                    config = json.load(f)
                    model = config.get("llmModel", "llama3.2")
            except Exception:
                pass

        # Step 3: Parse JD details using Ollama
        parsed_jd = parse_jd_with_llm(jd_text, model=model)
        title = parsed_jd.get("Title", "Unknown Role")
        company = parsed_jd.get("Company", "Unknown Company")
        location = parsed_jd.get("Location", "Unknown Location")
        description = parsed_jd.get("Description", jd_text)
        contact_email = parsed_jd.get("ContactEmail", "").strip().lower()

        # Step 4: Extract CV and evaluate match score
        cv_text = get_candidate_cv()
        score_data = {}
        email_draft = {"subject": "", "body": ""}
        
        if cv_text and groq_client:
            # Score job against CV
            try:
                score_data = groq_client.get_match_score(cv_text, title, company, description, model=model)
            except Exception as e:
                score_data = {
                    "score": 0,
                    "match_score_pct": 0,
                    "acceptance_chance_pct": 0,
                    "reasoning": f"Scoring evaluation error: {str(e)}",
                    "interview_prep_topics": []
                }
            
            # Generate Cover Letter / Outreach Draft
            try:
                cl_data = groq_client.generate_cover_letter(cv_text, title, company, description, model=model)
                email_draft["subject"] = f"Application & Outreach for {title} - Akash Kumar Mallick"
                
                salutation = cl_data.get('salutation', 'Dear Hiring Manager,')
                paragraphs = "\n\n".join(cl_data.get('paragraphs', []))
                sign_off = cl_data.get('sign_off', 'Sincerely,\n\nAkash Kumar Mallick')
                
                email_draft["body"] = f"{salutation}\n\n{paragraphs}\n\n{sign_off}"
            except Exception:
                pass

        # Default fallback values for scoring if CV wasn't found or scoring failed
        score_val = score_data.get("match_score_pct", 0)
        reasoning = score_data.get("reasoning", "No CV analysis performed.")
        acceptance_chance = score_data.get("acceptance_chance_pct", 0)
        prep_topics = score_data.get("interview_prep_topics", [])

        # Step 5: Save/Sync JD to jobs database and JSON
        new_job_doc = {
            "Title": title,
            "Company": company,
            "normalized_company": normalize_company_name(company) if mongo_client else company.lower(),
            "Location": location,
            "ContactEmail": contact_email,
            "ReferenceURL": ref_url or title + "_" + company,
            "Description": description,
            "Score": score_val,
            "Status": "Pending",
            "sent_emails": []
        }

        # Save to frontend_jobs.json
        jobs_file = "frontend_jobs.json"
        all_jobs = []
        if os.path.exists(jobs_file):
            try:
                with open(jobs_file, "r", encoding="utf-8") as f:
                    all_jobs = json.load(f)
            except Exception:
                all_jobs = []

        # Check for duplicate
        found = False
        target_ref = new_job_doc["ReferenceURL"]
        for j in all_jobs:
            j_ref = j.get("ReferenceURL") or j.get("url") or ""
            if j_ref == target_ref:
                j.update(new_job_doc)
                found = True
                break
        
        if not found:
            all_jobs.append(new_job_doc)

        with open(jobs_file, "w", encoding="utf-8") as f:
            json.dump(all_jobs, f, indent=2, ensure_ascii=False)

        # Sync to MongoDB collection 'jobs'
        db = get_db() if mongo_client else None
        if db is not None:
            try:
                jobs_coll = db["jobs"]
                jobs_coll.update_one(
                    {"ReferenceURL": target_ref},
                    {"$set": {
                        "Title": title,
                        "Company": company,
                        "normalized_company": new_job_doc["normalized_company"],
                        "Location": location,
                        "ContactEmail": contact_email,
                        "ReferenceURL": target_ref,
                        "Description": description,
                        "Score": score_val,
                        "Status": "Pending",
                        "updated_at": datetime.utcnow()
                    }},
                    upsert=True
                )
            except Exception as e:
                print(f"MongoDB jobs sync error: {e}", file=sys.stderr)

        # Step 6: Database matches with existing HR list
        matched_hrs = []
        norm_company = new_job_doc["normalized_company"]
        
        # Upsert contact email if found in JD and not already in database
        extracted_email_added = False
        if db is not None and contact_email:
            try:
                hr_coll = db["hr_contacts"]
                existing_email = hr_coll.find_one({
                    "$or": [
                        {"proEmail": contact_email},
                        {"linkedinEmail": contact_email}
                    ]
                })
                if not existing_email:
                    # Automatically create a new HR contact from the JD!
                    new_contact = {
                        "firstName": "HR",
                        "lastName": "Recruiter",
                        "company_name": company,
                        "normalized_company": norm_company,
                        "proEmail": contact_email,
                        "job_title": "Recruiting / Hiring Team",
                        "status": "HR_SCANNED",
                        "tags": ["EXTRACTED_FROM_JD", "AUTO_ADDED"],
                        "updated_at": datetime.utcnow()
                    }
                    hr_coll.insert_one(new_contact)
                    extracted_email_added = True
            except Exception as e:
                print(f"MongoDB hr_contacts insert error: {e}", file=sys.stderr)

        if db is not None and norm_company:
            try:
                hr_coll = db["hr_contacts"]
                # Match by exact normalized company or substring matches
                all_hrs = list(hr_coll.find({}, {"_id": 0}))
                for hr in all_hrs:
                    hr_norm = hr.get("normalized_company") or normalize_company_name(hr.get("company_name", ""))
                    if hr_norm:
                        if hr_norm == norm_company:
                            matched_hrs.append(hr)
                        elif (norm_company in hr_norm or hr_norm in norm_company) and len(norm_company) > 3 and len(hr_norm) > 3:
                            if hr not in matched_hrs:
                                matched_hrs.append(hr)
            except Exception as e:
                print(f"MongoDB HR matching error: {e}", file=sys.stderr)

        # Output the aggregated result
        output_result = {
            "success": True,
            "job": new_job_doc,
            "cvEvaluated": bool(cv_text),
            "score": score_val,
            "reasoning": reasoning,
            "acceptanceChance": acceptance_chance,
            "prepTopics": prep_topics,
            "matchedContacts": matched_hrs,
            "extractedEmail": contact_email,
            "extractedEmailAdded": extracted_email_added,
            "emailDraft": email_draft
        }

        print(json.dumps(make_serializable(output_result)))

    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        sys.exit(1)

if __name__ == "__main__":
    main()
