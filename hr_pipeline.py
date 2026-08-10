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

# Import Groq client helper if available
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")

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
            # Clean up trailing noisy words
            candidate = re.sub(r'\b(Hiring|Recruitment|Gurugram|Delhi|India|Haryana)\b.*', '', candidate, flags=re.IGNORECASE).strip()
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
    """Enriches a single HR prospect record dict."""
    first_name = record.get("firstName", "").strip()
    last_name = record.get("lastName", "").strip()
    job_title = record.get("job_title", "").strip()
    occupation = record.get("occupation", "").strip()
    company_name = record.get("company_name", "").strip()
    company_website = record.get("company_website", "").strip()
    company_linkedinUrl = record.get("company_linkedinUrl", "").strip()
    pro_email = record.get("proEmail", "").strip()
    linkedin_email = record.get("linkedinEmail", "").strip()
    
    # 1. Extract Company Name if empty
    if not company_name:
        company_name = extract_company_from_text(job_title)
        if not company_name:
            company_name = extract_company_from_text(occupation)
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
        
    # 4. Email Permutations & Safety Check against failed attempts
    domain = ""
    if company_website:
        domain_match = re.search(r'https?://(?:www\.)?([^/]+)', company_website)
        if domain_match:
            domain = domain_match.group(1)
            
    if not pro_email and domain and first_name:
        candidates = generate_email_permutations(first_name, last_name, domain)
        valid_email = ""
        for cand in candidates:
            # Check if this email pattern was previously attempted & failed
            if mongo_client and mongo_client.is_email_attempted_or_failed(cand):
                print(f"Skipping duplicate failed email candidate: {cand}")
                continue
            
            # Select first candidate as active predicted email and record attempt
            valid_email = cand
            if mongo_client:
                mongo_client.record_email_attempt(cand, status="attempted", reason="Generated permutation")
            break
            
        if valid_email:
            record["proEmail"] = valid_email
            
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
    
    enriched_records = []
    for idx, rec in enumerate(records):
        enriched = enrich_hr_record(rec)
        enriched_records.append(enriched)
        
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
    if output_filepath and fieldnames:
        clean_csv_records = []
        for rec in enriched_records:
            clean_rec = {k: rec.get(k, "") for k in fieldnames}
            clean_csv_records.append(clean_rec)
            
        with open(output_filepath, 'w', encoding='utf-8', newline='') as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(clean_csv_records)
        print(f"Saved reformed CSV to {output_filepath}")
        
    return enriched_records

if __name__ == "__main__":
    test_csv = "Gurugram.csv"
    reformed_out = "outputs/Reformed_Gurugram.csv"
    os.makedirs("outputs", exist_ok=True)
    res = process_csv(test_csv, reformed_out)
    print(f"Finished processing {len(res)} HR records.")
