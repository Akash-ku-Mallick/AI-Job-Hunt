import os
import sys
import json
import re
import uuid
import argparse
import time
import subprocess
from datetime import datetime

# Add root folder to sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

try:
    from mongo_client import get_db, is_connected, normalize_company_name
except ImportError:
    get_db = lambda: None
    is_connected = lambda: False
    normalize_company_name = lambda name: name.lower().strip() if name else ""

try:
    import groq_client
except ImportError:
    groq_client = None

try:
    from jd_parser import get_candidate_cv, run_browser_cmd
except ImportError:
    def get_candidate_cv():
        return ""
    def run_browser_cmd(args):
        return subprocess.CompletedProcess(args=args, returncode=1, stdout="", stderr="browser-act not found")

FALLBACK_JSON = os.path.join(os.path.dirname(__file__), "frontend_referrals.json")

def load_local_referrals():
    if os.path.exists(FALLBACK_JSON):
        try:
            with open(FALLBACK_JSON, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []
    return []

def save_local_referrals(records):
    try:
        with open(FALLBACK_JSON, "w", encoding="utf-8") as f:
            json.dump(records, f, indent=2, default=str)
    except Exception as e:
        print(f"Error writing to local referrals json: {e}", file=sys.stderr)

def get_referral_by_id(record_id):
    db = get_db()
    if db is not None:
        try:
            from bson.objectid import ObjectId
            query = {"_id": ObjectId(record_id)} if ObjectId.is_valid(record_id) else {"_id": record_id}
            doc = db["referrals"].find_one(query)
            if doc:
                doc["_id"] = str(doc["_id"])
                return doc
        except Exception as e:
            print(f"Mongo fetch error: {e}", file=sys.stderr)
    
    local_records = load_local_referrals()
    for rec in local_records:
        if str(rec.get("_id")) == str(record_id):
            return rec
    return None

def save_referral_record(doc):
    if "_id" not in doc or not doc["_id"]:
        doc["_id"] = str(uuid.uuid4())
        
    doc["updatedAt"] = datetime.utcnow().isoformat()
    if "createdAt" not in doc:
        doc["createdAt"] = datetime.utcnow().isoformat()
        
    db = get_db()
    if db is not None:
        try:
            from bson.objectid import ObjectId
            doc_copy = dict(doc)
            rec_id = doc_copy["_id"]
            filter_q = {"_id": ObjectId(rec_id)} if ObjectId.is_valid(rec_id) else {"_id": rec_id}
            db["referrals"].replace_one(filter_q, doc_copy, upsert=True)
        except Exception as e:
            print(f"MongoDB save error: {e}", file=sys.stderr)

    local_records = load_local_referrals()
    updated = False
    for idx, item in enumerate(local_records):
        if str(item.get("_id")) == str(doc["_id"]):
            local_records[idx] = doc
            updated = True
            break
    if not updated:
        local_records.insert(0, doc)
        
    save_local_referrals(local_records)
    return doc["_id"]

def scrape_referee_profile(profile_url):
    """
    Attempts to scrape referee profile using browser-act CLI
    """
    if not profile_url:
        return {
            "name": "LinkedIn Contact",
            "headline": "Team Member",
            "company": "Target Company",
            "scrapedEmail": "",
            "recentPostsSummary": "Active engineering team member."
        }
        
    session_id = "referral-session"
    nav_res = run_browser_cmd(["--session", session_id, "navigate", profile_url])
    time.sleep(3)
    get_res = run_browser_cmd(["--session", session_id, "get", "html"])
    html = get_res.stdout or ""
    
    name = "LinkedIn Contact"
    headline = "Professional"
    company = ""
    email = ""
    posts_summary = ""
    
    if html:
        from bs4 import BeautifulSoup
        soup = BeautifulSoup(html, 'html.parser')
        
        name_elem = soup.find(class_=re.compile(r'text-heading-xlarge|pv-top-card-layout__title|profile-top-card-v2-card-name'))
        if name_elem:
            name = name_elem.get_text(strip=True)
        else:
            h1 = soup.find('h1')
            if h1:
                name = h1.get_text(strip=True)
                
        occ_elem = soup.find(class_=re.compile(r'text-body-medium|pv-top-card-layout__headline|profile-top-card-v2-card-headline'))
        if occ_elem:
            headline = occ_elem.get_text(strip=True)
            
        emails = re.findall(r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', html)
        if emails:
            filtered = [e for e in emails if not any(x in e.lower() for x in ['linkedin.com', 'schema.org', 'w3.org', 'example.com'])]
            if filtered:
                email = filtered[0]
                
        match = re.search(r'\b(?:at|@)\s+([A-Za-z0-9\s\.\,\-\&]+)', headline)
        if match:
            company = match.group(1).strip()
            
    name = re.sub(r'\s*\([^)]*\)\s*', ' ', name).strip()
    return {
        "name": name if name else "LinkedIn Contact",
        "headline": headline if headline else "Professional",
        "company": company if company else "",
        "scrapedEmail": email,
        "recentPostsSummary": f"Profile extracted from {profile_url}. Active in tech and engineering."
    }

def research_referral_flow(company, jd_text=""):
    """
    Researches organization standard referral flow
    """
    company_clean = company.strip().lower()
    
    requires_candidate_link = False
    explanation = ""
    candidate_share_link = ""
    
    if any(k in jd_text.lower() for k in ["apply via link", "myworkdayjobs", "greenhouse.io", "lever.co"]):
        requires_candidate_link = True
        explanation = f"{company} utilizes an automated ATS career portal (e.g. Greenhouse/Lever/Workday). The referee requires candidate's direct application tracking link to attach to the referral form."
        candidate_share_link = f"https://careers.{company_clean.replace(' ', '')}.com/apply"
    else:
        requires_candidate_link = False
        explanation = f"{company} allows direct internal employee referral submissions through their internal HR portal. The referee will submit candidate resume & details directly."
        candidate_share_link = ""
        
    flow_type = "candidate_apply_required" if requires_candidate_link else "referee_portal_submission"
    return {
        "flowType": flow_type,
        "explanation": explanation,
        "candidateShareLink": candidate_share_link
    }

def generate_llm_referral_pitch(cv_text, jd_text, referee_info, referral_flow, custom_prompt=""):
    """
    Calls local LLM (Ollama via groq_client) to generate structured referral message pitch & suggested prompts.
    """
    if not groq_client:
        return {
            "jobTitle": "Software Engineer",
            "company": referee_info.get("company") or "Target Company",
            "pitch": f"Hi {referee_info.get('name', 'there')},\n\nI noticed your work at {referee_info.get('company', 'the team')} and saw the open position. With my background in Full Stack & Systems Development, I believe I'd be a strong fit. Would you be open to referring me for this role?\n\nBest regards,\nCandidate",
            "suggestedPrompts": ["Make the pitch more concise", "Highlight React & Node.js expertise", "Use a warm informal tone"]
        }

    system_prompt = (
        "You are an expert career strategist and executive coach.\n"
        "Your task is to analyze candidate CV details, Job Description, referee profile summary, and organization referral workflow policy, "
        "and generate a compelling, natural, highly persuasive referral request pitch.\n\n"
        "Output ONLY a valid JSON object with the following keys:\n"
        "- \"jobTitle\": string (extracted job title)\n"
        "- \"company\": string (company name)\n"
        "- \"pitch\": string (the complete customized referral message text addressed to the referee)\n"
        "- \"suggestedPrompts\": list of 3 concise prompt modification pills for quick refinement (e.g. 'Make the pitch more concise', 'Emphasize full-stack React experience', 'Use a warm informal tone')\n\n"
        "Do not include any extra text outside of the JSON."
    )

    if custom_prompt:
        system_prompt += f"\n\nCUSTOM PROMPT INSTRUCTIONS FROM USER (MUST FOLLOW):\n{custom_prompt}"

    user_message = (
        f"Candidate Resume Summary:\n{cv_text[:2000]}\n\n"
        f"Job Description:\n{jd_text[:2500]}\n\n"
        f"Referee Profile:\nName: {referee_info.get('name')}\nHeadline: {referee_info.get('headline')}\nSummary: {referee_info.get('recentPostsSummary')}\n\n"
        f"Organization Referral Policy:\n{referral_flow.get('explanation')}\n"
    )

    try:
        import requests
        url = groq_client.OLLAMA_URL
        model = groq_client.DEFAULT_MODEL
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
            ],
            "format": "json",
            "stream": False,
            "options": {"temperature": 0.3}
        }
        res = requests.post(url, json=payload, timeout=45)
        res.raise_for_status()
        content = res.json().get("message", {}).get("content", "").strip()
        parsed = json.loads(content)
        return parsed
    except Exception as e:
        print(f"Error calling LLM for referral pitch: {e}", file=sys.stderr)
        return {
            "jobTitle": "Engineering Role",
            "company": referee_info.get("company") or "Target Company",
            "pitch": f"Hi {referee_info.get('name', 'there')},\n\nI came across your profile and noticed open engineering opportunities at {referee_info.get('company', 'your company')}. Given my strong technical experience, I'd love to connect and see if you would be open to submitting a referral for me.\n\nBest regards,",
            "suggestedPrompts": ["Make the pitch more concise", "Use a more formal recommendation", "Highlight system architecture skills"]
        }

def main():
    sys.stdout.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser(description="Analyze referral, scrape referee, research org policy, and generate pitch")
    parser.add_argument("--jd-text", default="", help="Raw JD text")
    parser.add_argument("--jd-url", default="", help="JD URL")
    parser.add_argument("--referee-urls", default="", help="Comma-separated referee profile URLs")
    parser.add_argument("--custom-prompt", default="", help="Custom prompt instruction")
    parser.add_argument("--record-id", default="", help="Existing referral record ID")
    args = parser.parse_args()

    candidate_cv = get_candidate_cv()

    ref_urls = [u.strip() for u in args.referee_urls.split(",") if u.strip()] if args.referee_urls else []
    primary_url = ref_urls[0] if ref_urls else ""

    referee_info = scrape_referee_profile(primary_url)
    company_name = referee_info.get("company") or "Target Organization"
    referral_flow = research_referral_flow(company_name, args.jd_text)

    llm_res = generate_llm_referral_pitch(candidate_cv, args.jd_text, referee_info, referral_flow, args.custom_prompt)

    job_title = llm_res.get("jobTitle") or "Software Engineer"
    company = llm_res.get("company") or company_name
    pitch = llm_res.get("pitch", "")

    rec_id = args.record_id if args.record_id else str(uuid.uuid4())
    doc = {
        "_id": rec_id,
        "jobTitle": job_title,
        "company": company,
        "normalized_company": normalize_company_name(company),
        "jdText": args.jd_text,
        "jdUrl": args.jd_url,
        "refereeUrls": ref_urls,
        "refereeProfile": referee_info,
        "referralFlow": referral_flow,
        "currentPitch": pitch,
        "chatHistory": [
            {
                "role": "assistant",
                "content": f"I've evaluated the Job Description and scraped {referee_info.get('name')}'s profile. Here is your custom referral request pitch along with {company}'s referral policy details.",
                "timestamp": datetime.utcnow().isoformat()
            }
        ],
        "suggestedPrompts": llm_res.get("suggestedPrompts", [
            "Make the pitch more concise",
            "Use a more professional recommendation",
            "Highlight React & Node.js skills"
        ]),
        "status": "Scrapped",
        "outreach_history": []
    }

    saved_id = save_referral_record(doc)
    doc["_id"] = saved_id

    output = {
        "success": True,
        "id": saved_id,
        "data": doc
    }
    print(json.dumps(output))

if __name__ == "__main__":
    main()
