import os
import sys

if hasattr(sys.stdout, "reconfigure") and sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure") and sys.stderr.encoding != "utf-8":
    try:
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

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

try:
    import tavily_search
    from tavily_search import search_company_intelligence
except ImportError:
    tavily_search = None
    search_company_intelligence = None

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

def run_browser_cmd(args, timeout=12):
    # Retrieve browser-act path from authenticated_scraper if possible
    browser_act_path = "browser-act"
    try:
        from authenticated_scraper import get_browser_act_path
        browser_act_path = get_browser_act_path()
    except Exception:
        pass
    
    cmd = [browser_act_path] + args
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", timeout=timeout)
        return result
    except subprocess.TimeoutExpired:
        print(f"[Warning] browser command timed out after {timeout}s: {' '.join(args)}", file=sys.stderr)
        return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr="TimeoutExpired")
    except Exception as e:
        # Fallback to direct path or simple call
        try:
            result = subprocess.run(["browser-act"] + args, capture_output=True, text=True, encoding="utf-8", timeout=timeout)
            return result
        except Exception:
            return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr=str(e))

def get_or_create_browser():
    res = run_browser_cmd(["browser", "list"], timeout=6)
    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    res = run_browser_cmd(["browser", "create", "--type", "chrome-direct", "--name", "jd-automation-browser", "--desc", "Browser profile for JD automation"], timeout=10)
    if res.stdout:
        match = re.search(r'id=([a-zA-Z0-9_]+)', res.stdout)
        if match:
            return match.group(1)
            
    return None

def resolve_known_company(ref_url, db=None):
    """Returns the company already known for this job URL (stored job record, or Indeed's employer field), else None."""
    if not ref_url:
        return None
    try:
        from scraper_engine.indeed_provider import clean_company_name, fetch_single_indeed_company
    except Exception:
        return None
    if db is not None:
        try:
            doc = db["jobs"].find_one({"$or": [{"ReferenceURL": ref_url}, {"url": ref_url}]}, {"Company": 1})
            name = clean_company_name((doc or {}).get("Company"))
            if name:
                return name
        except Exception:
            pass
    if "indeed.com" in ref_url:
        m_jk = re.search(r'jk=([a-zA-Z0-9]+)', ref_url)
        if m_jk:
            try:
                return fetch_single_indeed_company(m_jk.group(1))
            except Exception:
                pass
    return None

def scrape_url(url):
    """Scrapes a URL using fast API extractors, browser-act stealth-extract, requests fallback and headed browser fallback."""
    # 0. Fast-path for Indeed job URLs (bypasses Cloudflare block in < 400ms)
    if "indeed.com" in url:
        m_jk = re.search(r'jk=([a-zA-Z0-9]+)', url)
        if m_jk:
            try:
                from scraper_engine.indeed_provider import fetch_single_indeed_jd
                full_jd = fetch_single_indeed_jd(m_jk.group(1))
                if full_jd and len(full_jd.strip()) > 100:
                    return full_jd.strip()
            except Exception:
                pass

    # 1. Try browser-act stealth-extract first with strict timeout
    try:
        res = run_browser_cmd(["stealth-extract", url, "--content-type", "text"], timeout=10)
        if res.returncode == 0 and res.stdout and len(res.stdout.strip()) > 150:
            return res.stdout.strip()
    except Exception:
        pass
    
    # 2. Fallback to requests and BeautifulSoup with strict timeout
    fallback_err = ""
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        resp = requests.get(url, headers=headers, timeout=8)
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
            run_browser_cmd(["browser", "open", browser_id, url, "--session", session_id, "--headed"], timeout=10)
            import time
            time.sleep(3) # Short wait for page load
            
            # Fetch page markdown
            res = run_browser_cmd(["--session", session_id, "get", "markdown"], timeout=8)
            
            # Close the session to release the CDP lock
            run_browser_cmd(["session", "close", session_id], timeout=4)
            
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

def extract_url_with_regex(text):
    """Extracts candidate job posting URL from raw text if present."""
    if not text:
        return ""
    patterns = [
        r'https?://[^\s<>"]+(?:linkedin\.com/jobs/view/\d+|indeed\.com/viewjob[^\s<>"]+|glassdoor\.com[^\s<>"]+|lever\.co/[^\s<>"]+|greenhouse\.io/[^\s<>"]+|workday\.com[^\s<>"]+|smartrecruiters\.com[^\s<>"]+)',
        r'https?://[^\s<>"]+(?:jobs?|careers?|apply|postings?)[^\s<>"]*'
    ]
    for p in patterns:
        m = re.search(p, text, re.IGNORECASE)
        if m:
            clean = m.group(0).rstrip('.,;:)">]')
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

    # Heuristic firmographics extraction from text (e.g. LinkedIn scraped lines)
    emp_match = re.search(r'(\d+[\s\-]*(?:to|\-)?[\s]*\d+)\s+employees', jd_text, re.IGNORECASE)
    linkedin_hc_match = re.search(r'(\d+)\s+on\s+LinkedIn', jd_text, re.IGNORECASE)
    funding_match = re.search(r'(Series\s+[A-E]|Seed|YC\s+[SW]\d{2}|Venture[-\s]backed|funded)', jd_text, re.IGNORECASE)
    foreign_hq_match = re.search(r'(San Francisco|New York|London|Berlin|Seattle|Austin|Boston|Silicon Valley|California|United States|UK|Germany|Singapore)', jd_text, re.IGNORECASE)
    india_hub_match = re.search(r'(Bengaluru|Bangalore|Hyderabad|Gurugram|Gurgaon|Pune|Noida|Mumbai)', jd_text, re.IGNORECASE)

    global_hc = emp_match.group(1).strip() if emp_match else "Unknown"
    india_hc = f"~{linkedin_hc_match.group(1).strip()} on LinkedIn" if linkedin_hc_match else "Unknown"
    parent_hq = foreign_hq_match.group(1).strip() if foreign_hq_match else "Unknown"
    investor_orig = funding_match.group(1).strip() if funding_match else "Unknown"

    # Check if India headcount or global headcount matches early GCC target (35 to 150)
    is_50_100_target = False
    if linkedin_hc_match:
        try:
            cnt = int(linkedin_hc_match.group(1))
            if 35 <= cnt <= 150:
                is_50_100_target = True
        except Exception:
            pass
    if not is_50_100_target and ("50" in global_hc or "51-200" in global_hc or "11-50" in global_hc or "50-100" in global_hc):
        is_50_100_target = True

    is_foreign_gcc = bool(foreign_hq_match and india_hub_match)
    if is_foreign_gcc and is_50_100_target:
        tier = "TARGET_GCC_50_100"
        badge = f"🎯 {parent_hq} Early GCC (50–100 India)"
    elif is_foreign_gcc:
        tier = "SCALED_GCC"
        badge = f"🌐 {parent_hq} GCC / Subsidiary"
    else:
        tier = "UNKNOWN"
        badge = "🏢 Company Profile"


    fast_gcc_profile = {
        "parent_hq_country": parent_hq,
        "investor_origin": investor_orig,
        "global_headcount": global_hc,
        "india_headcount_est": india_hc,
        "is_foreign_subsidiary_or_gcc": is_foreign_gcc,
        "gcc_qualification": {
            "is_target_gcc_50_100": (tier == "TARGET_GCC_50_100"),
            "tier": tier,
            "badge": badge,
            "rationale": f"Heuristic signals from scraped text (Location: {location}, Headcount: {global_hc})."
        }
    }

    return {
        "Title": title,
        "Company": company,
        "Location": location,
        "Description": jd_text[:2000],
        "ContactEmail": email,
        "ContactPhone": phone,
        "gcc_profile": fast_gcc_profile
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
    
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Extract details from this text:\n\n{jd_text[:4000]}"}
    ]

    if groq_client and hasattr(groq_client, "call_ai_chat"):
        try:
            content = groq_client.call_ai_chat(messages, format_json=True, temperature=0.0, timeout=15, fallback_model=model)
            data = groq_client.safe_parse_json(content) if hasattr(groq_client, "safe_parse_json") else json.loads(content)
            if isinstance(data, dict) and data.get("Title"):
                return data
            return extract_fast_heuristic_jd(jd_text)
        except Exception as e:
            print(f"[Warning] AI JD extraction failed: {e}. Using fast heuristic fallback.", file=sys.stderr)
            return extract_fast_heuristic_jd(jd_text)

    # Fallback to direct Ollama call
    ollama_base = os.getenv("OLLAMA_URL") or os.getenv("OLLAMA_HOST", "http://localhost:11434")
    if not ollama_base.startswith("http://") and not ollama_base.startswith("https://"):
        ollama_base = f"http://{ollama_base}"
    OLLAMA_URL = ollama_base if ollama_base.endswith("/api/chat") else f"{ollama_base.rstrip('/')}/api/chat"

    payload = {
        "model": model,
        "messages": messages,
        "format": "json",
        "stream": False,
        "options": {
            "temperature": 0.0,
            "num_ctx": 4096
        }
    }

    try:
        response = requests.post(OLLAMA_URL, json=payload, timeout=40)
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "").strip()
        return json.loads(content)
    except Exception as e:
        print(f"[Warning] Ollama JD extraction failed: {e}. Using fast heuristic fallback.", file=sys.stderr)
        return extract_fast_heuristic_jd(jd_text)


def make_serializable(obj):
    if isinstance(obj, dict):
        return {str(k): make_serializable(v) for k, v in obj.items() if k != "_id"}
    elif isinstance(obj, list):
        return [make_serializable(x) for x in obj]
    elif isinstance(obj, datetime):
        return obj.isoformat()
    elif type(obj).__name__ == "ObjectId" or str(type(obj)) == "<class 'bson.objectid.ObjectId'>":
        return str(obj)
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

def load_outreach_identity(user_id, db, profile_config):
    """Candidate dict + writing samples for outreach drafts: the given user's DB record (resumeContext, links,
    writingSamples), else the primary user, else profile_config.json. Never hardcoded values."""
    user = None
    if db is not None:
        try:
            from bson import ObjectId
            if user_id:
                user = db["users"].find_one({"_id": ObjectId(str(user_id))})
            if not user and mongo_client:
                pid = mongo_client.get_primary_user_id(db)
                user = db["users"].find_one({"_id": pid}) if pid else None
        except Exception as e:
            print(f"Could not load user for outreach: {e}", file=sys.stderr)
    pc = profile_config or {}
    u = user or {}
    pick = lambda k: (u.get(k) or pc.get(k) or "")
    candidate = {
        "name": pick("name"), "email": pick("email"), "phone": pick("phone"),
        "linkedin": pick("linkedin"), "github": pick("github"),
        "resumeContext": u.get("resumeContext") or "",
        "userId": str(u.get("_id")) if u.get("_id") else (str(user_id) if user_id else ""),
    }
    return candidate, list(u.get("writingSamples") or [])


def main():
    parser = argparse.ArgumentParser(description="JD to Apply Automation Parser")
    parser.add_argument("--url", type=str, default=None, help="URL of the Job Description")
    parser.add_argument("--text", type=str, default=None, help="Raw pasted Job Description text")
    parser.add_argument("--user-id", type=str, default=None, help="User whose profile and writing samples drive the outreach drafts (default: primary user)")
    parser.add_argument("--fast", action="store_true", help="Fast mode: instant heuristic extraction without blocking on heavy LLMs")
    args = parser.parse_args()

    if not args.url and not args.text:
        print(json.dumps({"success": False, "error": "Either --url or --text must be provided."}))
        sys.exit(1)

    try:
        jd_text = ""
        ref_url = args.url or ""
        db = get_db() if mongo_client else None
        
        # Step 1: Resolve JD text. Prefer provided text, then cached DB record, then scrape
        if args.text and len(args.text.strip()) > 30:
            jd_text = args.text
        elif args.url and db is not None:
            try:
                cached_job = db["jobs"].find_one({
                    "$or": [
                        {"ReferenceURL": args.url},
                        {"url": args.url}
                    ]
                })
                if cached_job and cached_job.get("Description") and len(cached_job["Description"].strip()) > 30:
                    jd_text = cached_job["Description"]
                    print(f"Loaded JD description from database cache for {args.url}", file=sys.stderr)
            except Exception:
                pass

        if not jd_text and args.url:
            jd_text = scrape_url(args.url)
        elif not jd_text:
            jd_text = args.text or ""

        # Auto-detect job link from text if ref_url wasn't passed explicitly
        if not ref_url and jd_text:
            found_url = extract_url_with_regex(jd_text)
            if found_url:
                ref_url = found_url

        if not jd_text or len(jd_text.strip()) < 20:
            print(json.dumps({"success": False, "error": "Job description content is too short or could not be retrieved."}))
            sys.exit(1)

        # Fast Mode: Return instant heuristic extraction and save initial job document in < 1 second
        if args.fast:
            fast_data = extract_fast_heuristic_jd(jd_text, ref_url=ref_url)
            fast_title = fast_data.get("Title", "Software Engineer")
            # A company known from the scraped record beats the regex guess, which can't see the employer in Indeed JD text
            fast_comp = resolve_known_company(ref_url, db) or fast_data.get("Company", "Target Company")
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
                "gcc_profile": fast_data.get("gcc_profile"),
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

            fast_company_research = {
                "company_detail": f"Technology opportunities at {fast_comp}",
                "companyDetail": f"Technology opportunities at {fast_comp}",
                "source_type": "Scraped Job Description",
                "sourceType": "Scraped Job Description",
                "research_summary": f"Fast extraction from job description context for {fast_comp}.",
                "researchSummary": f"Fast extraction from job description context for {fast_comp}.",
                "snippets_used": [jd_text[:250]],
                "snippetsUsed": [jd_text[:250]],
                "source_url": ref_url if (ref_url and ref_url.startswith("http")) else None,
                "sourceUrl": ref_url if (ref_url and ref_url.startswith("http")) else None,
                "source_links": [{"title": f"{fast_comp} Posting", "url": ref_url}] if (ref_url and ref_url.startswith("http")) else [],
                "sourceLinks": [{"title": f"{fast_comp} Posting", "url": ref_url}] if (ref_url and ref_url.startswith("http")) else [],
                "gcc_profile": fast_data.get("gcc_profile")
            }

            fast_subject = fast_title
            try:
                import outreach_writer
                fast_subject = outreach_writer.build_fallback_subject(
                    {
                        "title": fast_title,
                        "company": "" if (fast_comp or "").strip().lower() in ("", "unknown", "unknown company", "target company", "company") else fast_comp,
                        "description": jd_text,
                    },
                    candidate={},
                )
            except Exception:
                pass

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
                "companyResearch": fast_company_research,
                "gcc_profile": fast_data.get("gcc_profile"),
                "emailDraft": {"subject": fast_subject, "body": ""},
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
        # The LLM returns "" when the JD text never names the employer (typical for Indeed), so fall back to the known company
        company = (parsed_jd.get("Company") or "").strip()
        if company.lower() in ("", "unknown", "unknown company", "target company", "company"):
            company = resolve_known_company(ref_url, db) or ""
        company_known = bool(company)
        company = company or "Unknown Company"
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
        source_engine = "DuckDuckGo Search"
        if company and company.lower() not in ["unknown company", "target company"]:
            if search_company_intelligence:
                intel = search_company_intelligence(company, title)
                web_results = intel.get("results", [])
                source_engine = intel.get("source_type", "DuckDuckGo Search")
            else:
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
                    source_engine=source_engine,
                    model=model
                )
                if isinstance(res_obj, dict):
                    company_research = res_obj
                    company_detail = res_obj.get("company_detail", "")
                else:
                    company_detail = str(res_obj)
            except Exception as e:
                print(f"Company research error: {e}", file=sys.stderr)

        if not company_detail or not company_research:
            if not company_detail:
                company_detail = f"building innovative full-stack solutions at {company}"
            is_http = isinstance(ref_url, str) and ref_url.startswith("http")
            fast_data_pre = extract_fast_heuristic_jd(jd_text, ref_url=ref_url)
            fallback_gcc_prof = fast_data_pre.get("gcc_profile") or {
                "parent_hq_country": "Unknown",
                "investor_origin": "Unknown",
                "global_headcount": "Unknown",
                "india_headcount_est": "Unknown",
                "is_foreign_subsidiary_or_gcc": False,
                "gcc_qualification": {
                    "is_target_gcc_50_100": False,
                    "tier": "UNKNOWN",
                    "badge": "🏢 Technology Company",
                    "rationale": "Overview based on scraped context."
                }
            }
            company_research = {
                "company_detail": company_detail,
                "companyDetail": company_detail,
                "source_type": source_engine if web_results else "Scraped Job Description",
                "sourceType": source_engine if web_results else "Scraped Job Description",
                "research_summary": f"Standard overview generated for {company} based on {source_engine if web_results else 'Job Description'}.",
                "researchSummary": f"Standard overview generated for {company} based on {source_engine if web_results else 'Job Description'}.",
                "snippets_used": [description[:300]] if description else [],
                "snippetsUsed": [description[:300]] if description else [],
                "source_url": ref_url if is_http else None,
                "sourceUrl": ref_url if is_http else None,
                "source_links": [{"title": f"{company} Source", "url": ref_url}] if is_http else [],
                "sourceLinks": [{"title": f"{company} Source", "url": ref_url}] if is_http else [],
                "parent_hq_country": fallback_gcc_prof.get("parent_hq_country", "Unknown"),
                "investor_origin": fallback_gcc_prof.get("investor_origin", "Unknown"),
                "global_headcount": fallback_gcc_prof.get("global_headcount", "Unknown"),
                "india_headcount_est": fallback_gcc_prof.get("india_headcount_est", "Unknown"),
                "is_foreign_subsidiary_or_gcc": fallback_gcc_prof.get("is_foreign_subsidiary_or_gcc", False),
                "gcc_qualification": fallback_gcc_prof.get("gcc_qualification"),
                "gcc_profile": fallback_gcc_prof
            }


        # Step 4: Extract CV and evaluate match score & outreach draft
        cv_text = get_candidate_cv()
        score_data = {}
        email_draft = {"subject": "", "body": ""}
        whatsapp_draft = ""
        
        outreach_candidate, outreach_samples = load_outreach_identity(args.user_id, db, profile_config)
        p_name = outreach_candidate["name"]
        p_email = outreach_candidate["email"]
        p_phone = outreach_candidate["phone"]
        p_linkedin = outreach_candidate["linkedin"]
        p_github = outreach_candidate["github"]
        outreach_job = {"title": title, "company": company if company_known else "", "description": description}
        outreach_research = company_detail if company_detail and not company_detail.lower().startswith("building innovative") else ""
        if not outreach_candidate["resumeContext"]:
            outreach_candidate["resumeContext"] = cv_text or ""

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
            
            # Outreach email: written by the AI from this user's resume profile and writing samples
            # (outreach_writer falls back to the saved template when checks fail)
            try:
                import outreach_writer
                email_res = outreach_writer.write_message(
                    "email", outreach_job, outreach_candidate, research=outreach_research, samples=outreach_samples)
                email_draft["subject"] = email_res["subject"]
                email_draft["body"] = email_res["body"]
                email_draft["source"] = email_res["source"]
                email_draft["archetype"] = email_res["archetype"]
            except Exception as e:
                print(f"Error generating outreach email: {e}", file=sys.stderr)

        # Fallback email draft if not generated
        clean_comp_detail = company_detail.strip().rstrip(". ,;")
        if clean_comp_detail.lower().startswith("i noticed you're "):
            clean_comp_detail = clean_comp_detail[17:].strip().rstrip(". ,;")
        elif clean_comp_detail.lower().startswith("noticed you're "):
            clean_comp_detail = clean_comp_detail[15:].strip().rstrip(". ,;")
        elif clean_comp_detail.lower().startswith("saw that you're "):
            clean_comp_detail = clean_comp_detail[16:].strip().rstrip(". ,;")

        if not email_draft["subject"]:
            try:
                import outreach_writer
                email_draft["subject"] = outreach_writer.build_fallback_subject(
                    outreach_job,
                    candidate=outreach_candidate,
                    research=outreach_research,
                )
            except Exception:
                email_draft["subject"] = f"{title} - {p_name}" if p_name else title
        if not email_draft["body"]:
            sal = f"Hi {company} Team," if company_known else "Hi there,"
            p1 = f"I'm applying for the {title} role" + (f" at {company}" if company_known else "") + ". The requirements line up closely with my background."
            p2 = "I've attached my resume and I'm happy to walk through the most relevant projects on a quick call."
            c_line = " | ".join([x for x in [p_phone, p_linkedin, p_github] if x])
            so = f"Best,\n{p_name}" + (f"\n{c_line}" if c_line else "")
            email_draft["body"] = f"{sal}\n\n{p1}\n\n{p2}\n\n{so}"
            email_draft["source"] = "template"

        # Normalize score_data
        if isinstance(score_data, list):
            merged = {}
            for it in score_data:
                if isinstance(it, dict):
                    merged.update(it)
                elif isinstance(it, str) and not merged.get("reasoning"):
                    merged["reasoning"] = it
            score_data = merged
        elif not isinstance(score_data, dict):
            score_data = {}

        # Default fallback values for scoring if CV wasn't found or scoring failed
        score_val = score_data.get("match_score_pct")
        if score_val is None:
            raw_s = score_data.get("score")
            if raw_s is not None:
                try:
                    score_val = int(float(raw_s) * 10)
                except Exception:
                    score_val = 80 if cv_text else 0
            else:
                score_val = 80 if cv_text else 0
        else:
            try:
                score_val = int(float(score_val))
            except Exception:
                score_val = 80 if cv_text else 0

        reasoning = score_data.get("reasoning") or score_data.get("explanation")
        if not reasoning:
            reasoning = f"Strong alignment between candidate background and {title}." if cv_text else "No CV analysis performed."

        acceptance_chance = score_data.get("acceptance_chance_pct") or score_data.get("acceptanceChance")
        if acceptance_chance is None:
            acceptance_chance = max(30, score_val - 10) if cv_text else 0
        else:
            try:
                acceptance_chance = int(float(acceptance_chance))
            except Exception:
                acceptance_chance = max(30, score_val - 10)

        prep_topics = score_data.get("interview_prep_topics") or score_data.get("prep_topics") or []
        if not prep_topics and cv_text:
            prep_topics = [f"{title} Architecture", "Core Technology Deep Dive", "System Design & Problem Solving"]

        cv_evaluated = bool(cv_text and score_val > 0)

        # WhatsApp pitch draft: AI-written, template fallback inside outreach_writer
        try:
            import outreach_writer
            wa_res = outreach_writer.write_message(
                "whatsapp", outreach_job, outreach_candidate, research=outreach_research, samples=outreach_samples)
            whatsapp_draft = wa_res["body"]
        except Exception as e:
            print(f"Error generating WhatsApp draft: {e}", file=sys.stderr)
            whatsapp_draft = f"Hi! I applied for the {title} role" + (f" at {company}" if company_known else "") + f". Happy to share my resume.\n{p_name}"

        # Step 5: Save/Sync JD to jobs database and JSON
        gcc_prof = company_research.get("gcc_profile") if isinstance(company_research, dict) else None
        new_job_doc = {
            "Title": title,
            "Company": company if company_known else None,
            "normalized_company": (normalize_company_name(company) if mongo_client else company.lower()) if company_known else "",
            "Location": location,
            "ContactEmail": contact_email,
            "ContactPhone": contact_phone,
            "ReferenceURL": ref_url or title + "_" + company,
            "Description": description,
            "Score": score_val,
            "cvEvaluated": cv_evaluated,
            "reasoning": reasoning,
            "acceptanceChance": acceptance_chance,
            "prepTopics": prep_topics,
            "companyDetail": company_detail,
            "companyResearch": company_research,
            "gcc_profile": gcc_prof,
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
                        "Company": new_job_doc["Company"],
                        "normalized_company": new_job_doc["normalized_company"],
                        "Location": location,
                        "ContactEmail": contact_email,
                        "ContactPhone": contact_phone,
                        "ReferenceURL": target_ref,
                        "Description": description,
                        "Score": score_val,
                        "cvEvaluated": cv_evaluated,
                        "reasoning": reasoning,
                        "acceptanceChance": acceptance_chance,
                        "prepTopics": prep_topics,
                        "companyDetail": company_detail,
                        "companyResearch": company_research,
                        "gcc_profile": gcc_prof,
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
                        "company_name": new_job_doc["Company"],
                        "normalized_company": norm_company,
                        "proEmail": contact_email,
                        "proPhone": contact_phone,
                        "job_title": "Recruiting / Hiring Team",
                        "status": "HR_SCANNED",
                        "tags": ["EXTRACTED_FROM_JD", "AUTO_ADDED"],
                        "emailLabel": "untested",  # printed in the post, not checked: never verified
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
                        "company_name": new_job_doc["Company"],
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
            "cvEvaluated": cv_evaluated,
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
            "gcc_profile": gcc_prof,
            "emailDraft": email_draft,
            "whatsappDraft": whatsapp_draft
        }


        print(json.dumps(make_serializable(output_result)))

    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        sys.exit(1)

if __name__ == "__main__":
    main()
