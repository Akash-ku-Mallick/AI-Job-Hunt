import os
import csv
import re
import json
import time
import subprocess
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()

# Import MongoDB helper
try:
    import mongo_client
except ImportError:
    mongo_client = None

try:
    import email_verifier
except ImportError:
    email_verifier = None

# Import Groq client helper if available
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")

def sanitize_company_name(name):
    if not name or not isinstance(name, str):
        return ""
    clean = name.strip()
    # Strip off trailing phrases starting with noise words like "with experience", "specializing in", etc.
    clean = re.split(r'\s+\b(with|specializing|specialist|experienced|hiring|focusing|having|expert|talent|operations)\b', clean, flags=re.IGNORECASE)[0]
    clean = re.split(r'\s*[\-\|\:\;]\s*', clean)[0]
    clean = re.sub(r'\b(Hiring|Recruitment|Gurugram|Delhi|India|Haryana|Noida|Bengaluru|Bangalore|Mumbai)\b.*', '', clean, flags=re.IGNORECASE).strip()
    clean = re.sub(r'[\.\s\:\,\-]+$', '', clean).strip()
    if len(clean) > 50:
        clean = clean[:50].strip()
    return clean

def extract_company_from_text(text):
    if not text or not isinstance(text, str):
        return ""
        
    text_clean = text.strip()
    
    # Common patterns: "at Company Name", "@ Company Name", "| Company Name"
    patterns = [
        r'(?:at|@)\s+([A-Za-z0-9\s\.\&\-\'\(\)\:\/]+?)(?:\,|\;|\-\-|\-|\||$)',
        r'(?:HR|Human Resources|Recruiter|Talent Acquisition)\s*(?:Executive|Manager|Specialist|Professional|Consultant|Generalist|Lead|Director|Head|Administrator)?\s+at\s+([A-Za-z0-9\s\.\&\-\'\(\)\:\/]+?)(?:\,|\;|\-\-|\-|\||$)',
    ]
    
    for pat in patterns:
        match = re.search(pat, text_clean, re.IGNORECASE)
        if match:
            candidate = match.group(1).strip()
            candidate = sanitize_company_name(candidate)
            if candidate and len(candidate) > 2 and len(candidate) < 60:
                return candidate
                
    return ""

def guess_company_domain(company_name):
    if not company_name:
        return ""
    clean = re.sub(r'[\(\)\,\.\-\_\&]', ' ', company_name)
    clean = re.sub(r'\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b', '', clean, flags=re.IGNORECASE)
    words = clean.split()
    if not words:
        return ""
    base = "".join(words).lower()
    return f"{base}.com"

def generate_email_permutations(first_name, last_name, domain):
    if not first_name or not domain:
        return []
    
    fn = re.sub(r'[^a-zA-Z]', '', first_name.lower())
    ln = re.sub(r'[^a-zA-Z]', '', last_name.lower()) if last_name else ""
    
    permutations = []
    if fn and ln:
        permutations.append(f"{fn}.{ln}@{domain}")
        permutations.append(f"{fn}@{domain}")
        permutations.append(f"{fn}{ln}@{domain}")
        permutations.append(f"{fn[0]}{ln}@{domain}")
    elif fn:
        permutations.append(f"{fn}@{domain}")
        
    return permutations

def enrich_hr_record(record):
    """Enriches a single HR prospect record dict with flexible CSV header mapping."""
    first_name = (record.get("firstName") or record.get("First Name") or record.get("first_name") or record.get("FirstName") or "").strip()
    last_name = (record.get("lastName") or record.get("Last Name") or record.get("last_name") or record.get("LastName") or "").strip()
    job_title = (record.get("job_title") or record.get("Job Title") or record.get("Title") or record.get("title") or record.get("JobTitle") or "").strip()
    occupation = (record.get("occupation") or record.get("Occupation") or "").strip()
    company_name = (record.get("company_name") or record.get("Company Name") or record.get("Company") or record.get("company") or record.get("CompanyName") or "").strip()
    company_website = (record.get("company_website") or record.get("Company Website") or record.get("Website") or record.get("website") or "").strip()
    company_linkedinUrl = (record.get("company_linkedinUrl") or record.get("Company LinkedIn") or record.get("CompanyLinkedinUrl") or "").strip()
    pro_email = (record.get("proEmail") or record.get("Pro Email") or record.get("Work Email") or record.get("Email") or record.get("email") or "").strip()
    linkedin_email = (record.get("linkedinEmail") or record.get("LinkedIn Email") or record.get("linkedin_email") or "").strip()
    linkedin_url = (record.get("linkedinUrl") or record.get("LinkedIn URL") or record.get("LinkedIn") or record.get("linkedin") or record.get("Profile URL") or "").strip()

    company_name = sanitize_company_name(company_name)

    # Standardize dictionary keys for MongoDB & Frontend consistency
    record["firstName"] = first_name
    record["lastName"] = last_name
    record["job_title"] = job_title
    record["occupation"] = occupation
    record["company_name"] = company_name
    record["company_website"] = company_website
    record["company_linkedinUrl"] = company_linkedinUrl
    record["proEmail"] = pro_email
    record["linkedinEmail"] = linkedin_email
    record["linkedinUrl"] = linkedin_url
    
    # 1. Extract Company Name if empty
    if not company_name:
        company_name = sanitize_company_name(extract_company_from_text(job_title))
        if not company_name:
            company_name = sanitize_company_name(extract_company_from_text(occupation))
        record["company_name"] = company_name
        
    # 2. Enrich Company Website if empty
    if company_name and not company_website:
        domain = guess_company_domain(company_name)
        if domain:
            company_website = f"https://www.{domain}"
            record["company_website"] = company_website
            
    # 3. Enrich Company LinkedIn URL if empty
    if company_name and not company_linkedinUrl:
        slug = re.sub(r'[^a-zA-Z0-9\-]', '', company_name.lower().replace(" ", "-"))
        company_linkedinUrl = f"https://www.linkedin.com/company/{slug}/"
        record["company_linkedinUrl"] = company_linkedinUrl
        
    # 4. Real-Time SMTP Verification ("SMTP Tickling") & Catch-All AI Engine
    domain = ""
    if company_website:
        domain_match = re.search(r'https?://(?:www\.)?([^/]+)', company_website)
        if domain_match:
            domain = domain_match.group(1).strip().rstrip('/')

    if domain and first_name:
        if email_verifier:
            v_res = email_verifier.verify_and_rank_hr_emails(first_name, last_name, company_name, domain)
            if v_res and v_res.get("proEmail"):
                if not pro_email or v_res.get("emailConfidence", 0) >= 60:
                    record["proEmail"] = v_res["proEmail"]
                record["emailConfidence"] = v_res.get("emailConfidence", 75)
                record["verificationStatus"] = v_res.get("verificationStatus", "deliverable")
                record["isCatchAll"] = v_res.get("isCatchAll", False)
                record["smtpStatus"] = v_res.get("smtpStatus", "250 OK")
                record["mxHost"] = v_res.get("mxHost", "")
                record["verifiedAt"] = v_res.get("verifiedAt", datetime.utcnow().isoformat())
        elif not pro_email:
            candidates = generate_email_permutations(first_name, last_name, domain)
            valid_email = ""
            for cand in candidates:
                if mongo_client and mongo_client.is_email_attempted_or_failed(cand):
                    continue
                valid_email = cand
                break
            if valid_email:
                record["proEmail"] = valid_email
                record["emailConfidence"] = 70
                record["verificationStatus"] = "catch_all"
            
    record["enriched"] = True
    return record

def process_csv(csv_filepath, output_filepath=None):
    """Processes CSV file, enriches records, saves to MongoDB & outputs reformed CSV."""
    if not os.path.exists(csv_filepath):
        print(f"CSV file not found: {csv_filepath}")
        return []
        
    records = []
    with open(csv_filepath, 'r', encoding='utf-8', errors='ignore') as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames
        for row in reader:
            records.append(row)
            
    print(f"Loaded {len(records)} records from {csv_filepath}")
    
    from concurrent.futures import ThreadPoolExecutor, as_completed

    enriched_records = []
    max_workers = min(30, max(5, len(records) // 2)) if records else 10
    print(f"Enriching {len(records)} HR records in parallel using {max_workers} worker threads...")
    
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        future_to_rec = {executor.submit(enrich_hr_record, rec): rec for rec in records}
        for future in as_completed(future_to_rec):
            try:
                res = future.result()
                if res:
                    enriched_records.append(res)
            except Exception as err:
                print(f"Error enriching record: {err}")
        
    # Upsert to MongoDB if connected
    if mongo_client and mongo_client.is_connected():
        synced_count = mongo_client.upsert_hr_contacts(enriched_records)
        print(f"Upserted {synced_count} HR contacts into MongoDB.")
        mongo_client.log_activity(
            activity_type="HR_ENRICHED",
            title=f"Enriched {len(enriched_records)} HR Contacts",
            description=f"Processed and enriched HR contacts from {os.path.basename(csv_filepath)}. Updated company names, websites & email permutations.",
            metadata={"recordsCount": len(enriched_records), "syncedCount": synced_count, "source": csv_filepath},
            color="indigo"
        )
        
    # Save reformed CSV if output path specified
    if output_filepath and records:
        all_fields = list(fieldnames) if fieldnames else []
        for rec in enriched_records:
            for k in rec.keys():
                if k not in all_fields and k != "_id":
                    all_fields.append(k)
                    
        clean_csv_records = []
        for rec in enriched_records:
            clean_rec = {k: rec.get(k, "") for k in all_fields}
            clean_csv_records.append(clean_rec)
            
        with open(output_filepath, 'w', encoding='utf-8', newline='') as f:
            writer = csv.DictWriter(f, fieldnames=all_fields)
            writer.writeheader()
            writer.writerows(clean_csv_records)
        print(f"Saved reformed CSV to {output_filepath}")
        
    return enriched_records

if __name__ == "__main__":
    import sys
    input_csv = sys.argv[1] if len(sys.argv) > 1 else "Gurugram.csv"
    if not os.path.exists(input_csv) and os.path.exists("outputs/uploaded_hr.csv"):
        input_csv = "outputs/uploaded_hr.csv"

    output_csv = sys.argv[2] if len(sys.argv) > 2 else "outputs/Reformed_Gurugram.csv"
    os.makedirs("outputs", exist_ok=True)
    print(f"Running HR Enrichment pipeline for input file: '{input_csv}'...")
    res = process_csv(input_csv, output_csv)
    print(f"Finished processing {len(res)} HR records.")
