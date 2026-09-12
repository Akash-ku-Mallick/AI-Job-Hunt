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

from dotenv import load_dotenv
load_dotenv()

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

def normalize_phone_number(raw_phone):
    """Clean and normalize raw phone string into E.164 compliant format (e.g. +919876543210)."""
    if not raw_phone:
        return ""
    clean = re.sub(r"[^\d+]", "", str(raw_phone))
    digits = re.sub(r"\D", "", clean)
    
    if len(digits) == 10 and digits[0] in "6789":
        return f"+91{digits}"
    elif len(digits) == 11 and digits.startswith("0"):
        return f"+91{digits[1:]}"
    elif len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    elif clean.startswith("+") and len(digits) >= 10:
        return clean
    elif len(digits) >= 10:
        return f"+{digits}"
    return clean

def extract_phone_with_regex(text):
    """Regex fallback scanner to find Indian & international mobile/whatsapp numbers in scraped text."""
    if not text:
        return ""
    tel_match = re.search(r'tel:\s*([+\d\s-]{10,18})', text, re.IGNORECASE)
    if tel_match:
        norm = normalize_phone_number(tel_match.group(1))
        if len(re.sub(r"\D", "", norm)) >= 10:
            return norm

    patterns = [
        r'(?:whatsapp|call|contact|ph|phone|mobile|cv|resume|reach\s+us|connect)[\s\:\-]*((?:\+?91[\s\-]*)?[6-9]\d{9}|\+?\d{1,3}[\s\-]*\d{3,5}[\s\-]*\d{4,6})',
        r'(\+91[\s\-]?[6-9]\d{4}[\s\-]?\d{5})',
        r'\b([6-9]\d{9})\b'
    ]
    for pattern in patterns:
        matches = re.finditer(pattern, text, re.IGNORECASE)
        for m in matches:
            raw = m.group(1)
            norm = normalize_phone_number(raw)
            digits = re.sub(r"\D", "", norm)
            if len(digits) >= 10:
                return norm
    return ""

def extract_email_with_regex(text):
    """Finds contact email address from text."""
    if not text:
        return ""
    matches = re.findall(r'[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+', text)
    for m in matches:
        clean = m.strip(".,;:").lower()
        if not any(clean.endswith(ext) for ext in [".png", ".jpg", ".jpeg", ".svg", ".gif", ".webp"]):
            return clean
    return ""

def extract_fast_heuristic_jd(jd_text, ref_url=""):
    """Quick regex/heuristic parsing for instant fast-path response without waiting on LLM."""
    lines = [line.strip() for line in jd_text.splitlines() if line.strip()]
    first_few = " ".join(lines[:10])

    # Title detection
    title = "Software Engineer"
    title_match = re.search(r'(?:role|position|job title|title|hiring for|opening for)[\s\:\-]+([A-Za-z0-9\s\/\-\(\)]+)', first_few, re.IGNORECASE)
    if title_match:
        cand = title_match.group(1).strip()
        if len(cand) > 3 and len(cand) < 60:
            title = cand
    elif lines:
        # First non-trivial line often contains title
        for l in lines[:5]:
            if any(term in l.lower() for term in ["developer", "engineer", "lead", "architect", "manager", "intern", "analyst", "designer"]):
                title = l[:60].strip()
                break

    # Company detection
    company = "Target Company"
    comp_match = re.search(r'(?:company|organization|at|about)\s+([A-Z][A-Za-z0-9\s\.\,\&]+?)(?:\s+is|\s+looking|\s+hiring|\.|\n|$)', first_few)
    if comp_match:
        c = comp_match.group(1).strip()
        if 2 < len(c) < 40 and not any(k in c.lower() for k in ["role", "candidate", "responsibilities"]):
            company = c
    elif ref_url:
        import urllib.parse
        domain = urllib.parse.urlparse(ref_url).netloc
        parts = domain.replace("www.", "").split(".")
        if parts:
            company = parts[0].capitalize()

    # Location detection
    location = "Remote / India"
    loc_match = re.search(r'(?:location|job location|work location|base)[\s\:\-]+([A-Za-z0-9\s\,\-]+)', first_few, re.IGNORECASE)
    if loc_match:
        location = loc_match.group(1).strip()[:40]

    email = extract_email_with_regex(jd_text)
    phone = extract_phone_with_regex(jd_text)

    return {
        "Title": title,
        "Company": company,
        "Location": location,
        "Description": jd_text[:2000],
        "ContactEmail": email,
        "ContactPhone": phone
    }

def parse_jd_with_llm(jd_text, model="llama3.2"):
    """Uses Ollama to parse job description details from raw text with resilient timeout & fallback."""
    system_prompt = (
        "You are an expert technical recruiter analyzing job descriptions. "
        "Your task is to extract job details in JSON format.\n"
        "You must output ONLY a valid JSON object with the following keys:\n"
        "- \"Title\": The job title (string)\n"
        "- \"Company\": The company name (string)\n"
        "- \"Location\": The job location (string, default to 'Unknown')\n"
        "- \"Description\": A cleaned-up, structured version of the core job description and requirements (string)\n"
        "- \"ContactEmail\": A single contact email address (string, or empty string if none found)\n"
        "- \"ContactPhone\": A single contact phone number or WhatsApp number for CV submissions (string, or empty string if none found)\n"
        "Do not include any extra text, markdown formatting blocks (like ```json), or explanations outside of the JSON."
    )
    
    # Cap prompt to 4000 characters to keep local inference rapid
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Extract details from this text:\n\n{jd_text[:4000]}"}
        ],
        "format": "json",
        "stream": False,
        "options": {
            "temperature": 0.0,
            "num_ctx": 4096
        }
    }
    
    ollama_base = os.getenv("OLLAMA_URL") or os.getenv("OLLAMA_HOST", "http://localhost:11434")
    if not ollama_base.startswith("http://") and not ollama_base.startswith("https://"):
        ollama_base = f"http://{ollama_base}"
    OLLAMA_URL = ollama_base if ollama_base.endswith("/api/chat") else f"{ollama_base.rstrip('/')}/api/chat"

    try:
        response = requests.post(OLLAMA_URL, json=payload, timeout=120)
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "").strip()
        return json.loads(content)
    except Exception as e:
        print(f"[Warning] Ollama JD extraction timed out or failed: {e}. Using fast heuristic fallback.", file=sys.stderr)
        return extract_fast_heuristic_jd(jd_text)

def make_serializable(obj):
    if isinstance(obj, dict):
        return {k: make_serializable(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [make_serializable(x) for x in obj]
    elif isinstance(obj, datetime):
        return obj.isoformat()
    return obj

import urllib.parse

def fetch_web_search_results(query):
    """Performs a quick HTTP web search via DuckDuckGo HTML to extract snippets and target URLs."""
    if not query or len(query.strip()) < 3:
        return []
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        url = f"https://html.duckduckgo.com/html/?q={requests.utils.quote(query)}"
        resp = requests.get(url, headers=headers, timeout=8)
        if resp.status_code == 200:
            soup = BeautifulSoup(resp.text, 'html.parser')
            results = []
            seen_snippets = set()
            for res_div in soup.find_all('div', class_=re.compile(r'result|results_links'))[:10]:
                snippet_el = res_div.find(class_='result__snippet')
                link_el = res_div.find('a', class_='result__a') or res_div.find('a', class_='result__url')
                
                if snippet_el:
                    snippet = snippet_el.get_text().strip()
                    if not snippet or snippet in seen_snippets:
                        continue
                    seen_snippets.add(snippet)
                    
                    title = link_el.get_text().strip() if link_el else query
                    raw_href = link_el.get('href', '') if link_el else ''
                    
                    target_url = raw_href
                    if 'uddg=' in raw_href:
                        try:
                            parsed_qs = urllib.parse.parse_qs(urllib.parse.urlparse(raw_href).query)
                            if 'uddg' in parsed_qs:
                                target_url = parsed_qs['uddg'][0]
                        except Exception:
                            pass
                    if not target_url.startswith('http'):
                        target_url = f"https://duckduckgo.com{raw_href}" if raw_href.startswith('/') else raw_href
                        
                    if snippet and target_url.startswith('http'):
                        results.append({
                            "title": title,
                            "url": target_url,
                            "snippet": snippet
                        })
                        if len(results) >= 5:
                            break
            return results
    except Exception as e:
        print(f"DuckDuckGo search error: {e}", file=sys.stderr)
    return []

def main():
    parser = argparse.ArgumentParser(description="JD to Apply Automation Parser")
    parser.add_argument("--url", type=str, default=None, help="URL of the Job Description")
    parser.add_argument("--text", type=str, default=None, help="Raw pasted Job Description text")
    parser.add_argument("--fast", action="store_true", help="Fast mode: instant heuristic extraction without blocking on heavy LLMs")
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

        # Fast Mode: Return instant heuristic extraction and save initial job document in < 1 second
        if args.fast:
            fast_data = extract_fast_heuristic_jd(jd_text, ref_url=ref_url)
            fast_title = fast_data.get("Title", "Software Engineer")
            fast_comp = fast_data.get("Company", "Target Company")
            fast_loc = fast_data.get("Location", "Remote / India")
            fast_email = fast_data.get("ContactEmail", "")
            fast_phone = fast_data.get("ContactPhone", "")
            norm_comp = normalize_company_name(fast_comp) if mongo_client else fast_comp.lower().replace(" ", "")

            fast_job_doc = {
                "Title": fast_title,
                "Company": fast_comp,
                "normalized_company": norm_comp,
                "Location": fast_loc,
                "ContactEmail": fast_email,
                "ContactPhone": fast_phone,
                "ReferenceURL": ref_url,
                "Description": jd_text,
                "Status": "Enriching...",
                "Date": datetime.utcnow().strftime("%Y-%m-%d"),
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            }

            db = get_db() if mongo_client else None
            matched_hrs = []
            if db is not None:
                try:
                    jobs_coll = db["jobs"]
                    filter_q = {"ReferenceURL": ref_url} if ref_url else {"Company": fast_comp, "Title": fast_title}
                    jobs_coll.update_one(filter_q, {"$set": fast_job_doc}, upsert=True)
                    
                    if norm_comp:
                        all_hrs = list(db["hr_contacts"].find({}, {"_id": 0}))
                        for hr in all_hrs:
                            hr_norm = hr.get("normalized_company") or (normalize_company_name(hr.get("company_name", "")) if mongo_client else "")
                            if hr_norm and (hr_norm == norm_comp or norm_comp in hr_norm):
                                matched_hrs.append(hr)
                except Exception as e:
                    print(f"MongoDB fast mode error: {e}", file=sys.stderr)

            fast_result = {
                "success": True,
                "job": fast_job_doc,
                "fastMode": True,
                "cvEvaluated": False,
                "score": 0,
                "reasoning": "Extraction complete. Enriching full AI analysis in background...",
                "acceptanceChance": 0,
                "prepTopics": [],
                "matchedContacts": matched_hrs,
                "extractedEmail": fast_email,
                "extractedEmailAdded": False,
                "extractedPhone": fast_phone,
                "extractedPhoneAdded": False,
                "companyDetail": f"Technology opportunities at {fast_comp}",
                "companyResearch": None,
                "emailDraft": {"subject": f"{fast_title} Application — Akash Kumar Mallick", "body": ""},
                "whatsappDraft": ""
            }
            print(json.dumps(make_serializable(fast_result)))
            sys.exit(0)

        # Step 2: Load LLM model config and profile config
        model = "llama3.2"
        if os.path.exists("linkedin_config.json"):
            try:
                with open("linkedin_config.json", "r", encoding="utf-8") as f:
                    config = json.load(f)
                    model = config.get("llmModel", "llama3.2")
            except Exception:
                pass

        profile_config = {}
        if os.path.exists("profile_config.json"):
            try:
                with open("profile_config.json", "r", encoding="utf-8") as f:
                    profile_config = json.load(f)
            except Exception:
                pass

        # Step 3: Parse JD details using Ollama
        parsed_jd = parse_jd_with_llm(jd_text, model=model)
        title = parsed_jd.get("Title", "Unknown Role")
        company = parsed_jd.get("Company", "Unknown Company")
        location = parsed_jd.get("Location", "Unknown Location")
        description = parsed_jd.get("Description", jd_text)
        contact_email = parsed_jd.get("ContactEmail", "").strip().lower()
        
        # Phone extraction with regex fallback
        raw_phone = parsed_jd.get("ContactPhone", "").strip()
        if not raw_phone:
            raw_phone = extract_phone_with_regex(jd_text)
        contact_phone = normalize_phone_number(raw_phone)

        # Step 3.5: AI Company Research
        web_results = []
        if company and company.lower() != "unknown company":
            search_query = f"{company} product tech stack news"
            web_results = fetch_web_search_results(search_query)

        web_snippets_text = "\n".join([f"Source ({r['title']} - {r['url']}): {r['snippet']}" for r in web_results])

        company_detail = ""
        company_research = None
        if groq_client:
            try:
                res_obj = groq_client.research_company_detail(
                    company, title, description, 
                    web_snippets=web_snippets_text, 
                    web_results=web_results, 
                    ref_url=ref_url, 
                    model=model
                )
                if isinstance(res_obj, dict):
                    company_research = res_obj
                    company_detail = res_obj.get("company_detail", "")
                else:
                    company_detail = str(res_obj)
            except Exception as e:
                print(f"Company research error: {e}", file=sys.stderr)

        if not company_detail:
            company_detail = f"building innovative full-stack solutions at {company}"
            company_research = {
                "company_detail": company_detail,
                "source_type": "Scraped Job Description",
                "research_summary": f"Standard overview fallback generated for {company}.",
                "snippets_used": [description[:300]] if description else [],
                "source_url": ref_url if ref_url.startswith("http") else None,
                "source_links": [{"title": f"{company} Source", "url": ref_url}] if ref_url.startswith("http") else []
            }

        # Step 4: Extract CV and evaluate match score & outreach draft
        cv_text = get_candidate_cv()
        score_data = {}
        email_draft = {"subject": "", "body": ""}
        whatsapp_draft = ""
        
        p_name = profile_config.get("name", "Akash Kumar Mallick")
        p_email = profile_config.get("email")
        p_phone = profile_config.get("phone")
        p_linkedin = profile_config.get("linkedin")
        p_github = profile_config.get("github")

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
            
            # Generate Outreach Email Draft following strict user structure
            try:
                email_res = groq_client.generate_outreach_email(
                    cv_text, title, company, description, 
                    company_detail=company_research or company_detail, 
                    hiring_manager_name=None, 
                    profile_config=profile_config, 
                    model=model
                )
                email_draft["subject"] = email_res["subject"]
                email_draft["body"] = email_res["body"]
                company_detail = email_res.get("company_detail", company_detail)
                if email_res.get("company_research"):
                    company_research = email_res["company_research"]
            except Exception as e:
                print(f"Error generating outreach email: {e}", file=sys.stderr)

        # Fallback email draft if not generated
        clean_comp_detail = company_detail.strip().rstrip(". ,;")
        if not email_draft["subject"]:
            email_draft["subject"] = f"{title} — {p_name}"
        if not email_draft["body"]:
            sal = f"Hi {company} Team,"
            p1 = f"I'm applying for the {title} at {company} — I noticed you're {clean_comp_detail}, which lines up closely with the kind of full-stack work I've been doing."
            p2 = "Quick context: I joined 5Bix IT Solutions as an intern and was promoted to Lead Frontend Developer within 4 months, and I now lead a team of 3–5 engineers while building full-stack products (React/Next.js frontends, NestJS/Node.js backends, MongoDB/PostgreSQL) across healthtech, fintech, and edtech. Recent work includes a DICOM-based medical imaging platform and a KYC/payments-integrated fintech product."
            p3 = "I've attached my resume — happy to share more detail or walk through any of the projects on a quick call."
            c_line = " | ".join([x for x in [p_phone, p_linkedin, p_github] if x])
            so = f"Best, {p_name}\n{c_line}"
            email_draft["body"] = f"{sal}\n\n{p1}\n\n{p2}\n\n{p3}\n\n{so}"

        # Generate WhatsApp Pitch Draft
        wa_parts = [
            f"Hi! I am applying for the *{title}* position at *{company}*.",
            f"My CV match rating for this role is *{score_data.get('match_score_pct', 85)}%* based on my background in software development.",
            "I would love to share my CV / resume with you for review. Let me know if we can connect!",
            f"Best regards,\n*{p_name}*"
        ]
        if p_linkedin:
            wa_parts.append(f"LinkedIn: {p_linkedin}")
        whatsapp_draft = "\n\n".join(wa_parts)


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
            "ContactPhone": contact_phone,
            "ReferenceURL": ref_url or title + "_" + company,
            "Description": description,
            "Score": score_val,
            "cvEvaluated": bool(cv_text),
            "reasoning": reasoning,
            "acceptanceChance": acceptance_chance,
            "prepTopics": prep_topics,
            "companyDetail": company_detail,
            "companyResearch": company_research,
            "emailDraft": email_draft,
            "whatsappDraft": whatsapp_draft,
            "Status": "Pending",
            "sent_emails": [],
            "sent_phone_outreaches": [],
            "outreach_history": []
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
                        "ContactPhone": contact_phone,
                        "ReferenceURL": target_ref,
                        "Description": description,
                        "Score": score_val,
                        "cvEvaluated": bool(cv_text),
                        "reasoning": reasoning,
                        "acceptanceChance": acceptance_chance,
                        "prepTopics": prep_topics,
                        "companyDetail": company_detail,
                        "companyResearch": company_research,
                        "emailDraft": email_draft,
                        "whatsappDraft": whatsapp_draft,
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
                        "proPhone": contact_phone,
                        "job_title": "Recruiting / Hiring Team",
                        "status": "HR_SCANNED",
                        "tags": ["EXTRACTED_FROM_JD", "AUTO_ADDED"],
                        "updated_at": datetime.utcnow()
                    }
                    hr_coll.insert_one(new_contact)
                    extracted_email_added = True
            except Exception as e:
                print(f"MongoDB hr_contacts insert error: {e}", file=sys.stderr)

        # Upsert contact phone if found in JD and not already in database
        extracted_phone_added = False
        if db is not None and contact_phone:
            try:
                hr_coll = db["hr_contacts"]
                existing_phone = hr_coll.find_one({
                    "$or": [
                        {"proPhone": contact_phone},
                        {"phone": contact_phone}
                    ]
                })
                if not existing_phone:
                    new_phone_contact = {
                        "firstName": "HR",
                        "lastName": "Recruiter (WhatsApp)",
                        "company_name": company,
                        "normalized_company": norm_company,
                        "proPhone": contact_phone,
                        "phone": contact_phone,
                        "job_title": "Hiring Manager / Recruiter",
                        "status": "HR_SCANNED",
                        "tags": ["EXTRACTED_FROM_JD", "AUTO_ADDED_PHONE"],
                        "updated_at": datetime.utcnow()
                    }
                    hr_coll.insert_one(new_phone_contact)
                    extracted_phone_added = True
            except Exception as e:
                print(f"MongoDB hr_contacts phone insert error: {e}", file=sys.stderr)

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
            "extractedPhone": contact_phone,
            "extractedPhoneAdded": extracted_phone_added,
            "companyDetail": company_detail,
            "companyResearch": company_research,
            "emailDraft": email_draft,
            "whatsappDraft": whatsapp_draft
        }

        print(json.dumps(make_serializable(output_result)))

    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        sys.exit(1)

if __name__ == "__main__":
    main()
