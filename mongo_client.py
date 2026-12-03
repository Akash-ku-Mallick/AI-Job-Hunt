import os
import json
import re
import time
import threading
from datetime import datetime
from pymongo import MongoClient, errors
from dotenv import load_dotenv

load_dotenv()
if not os.getenv("MONGODB_URI"):
    dashboard_dir = os.path.join(os.path.dirname(__file__), "dashboard")
    load_dotenv(os.path.join(dashboard_dir, ".env"))
    load_dotenv(os.path.join(dashboard_dir, ".env.local"))

MONGO_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
DB_NAME = os.getenv("MONGODB_DB_NAME", "job_hunt_db")

_client = None
_client_lock = threading.Lock()
_last_failure = 0.0
_RECONNECT_BACKOFF_S = 5.0   # don't hammer an unreachable server on every call
_PROBE_TIMEOUT_MS = 6000     # quick "is the server reachable at all" check (offline detection)

# Atlas replica sets have short blips / primary elections (a few seconds). The long-lived client
# must wait them out instead of failing fast, so selection timeout is generous.
_CLIENT_OPTIONS = dict(
    serverSelectionTimeoutMS=15000,
    connectTimeoutMS=10000,
    socketTimeoutMS=45000,
    maxIdleTimeMS=60000,
    retryWrites=True,
    retryReads=True,
)

TRANSIENT_ERRORS = (errors.AutoReconnect, errors.ServerSelectionTimeoutError, errors.NetworkTimeout)


def _probe(uri):
    """Fast reachability check with a short timeout; returns True/False."""
    probe = None
    try:
        probe = MongoClient(uri, serverSelectionTimeoutMS=_PROBE_TIMEOUT_MS, connectTimeoutMS=_PROBE_TIMEOUT_MS)
        probe.admin.command('ping')
        return True
    except Exception:
        return False
    finally:
        if probe is not None:
            try:
                probe.close()
            except Exception:
                pass


def get_mongo_client():
    """Returns the process-wide MongoClient, or None if the server is unreachable.
    A failed connection is NOT cached forever: it is retried after a short backoff."""
    global _client, _last_failure
    if _client is not None:
        return _client
    with _client_lock:
        if _client is not None:
            return _client
        if _last_failure and (time.time() - _last_failure) < _RECONNECT_BACKOFF_S:
            return None
        try:
            if not _probe(MONGO_URI):
                _last_failure = time.time()
                return None
            _client = MongoClient(MONGO_URI, **_CLIENT_OPTIONS)
            _last_failure = 0.0
        except Exception:
            _client = None
            _last_failure = time.time()
    return _client


def is_connected():
    return get_mongo_client() is not None


def get_db():
    client = get_mongo_client()
    if client is not None:
        return client[DB_NAME]
    return None


def with_retry(fn, attempts=3, base_delay=1):
    """Run fn() and retry on transient Mongo errors (AutoReconnect, ServerSelectionTimeout,
    NetworkTimeout) with exponential backoff. Re-raises the last error."""
    last = None
    for i in range(max(1, attempts)):
        try:
            return fn()
        except TRANSIENT_ERRORS as e:
            last = e
            if i < attempts - 1:
                time.sleep(base_delay * (2 ** i))
    raise last

def get_primary_user_id(db=None):
    """Retrieves the primary user ObjectId from users collection."""
    if db is None:
        db = get_db()
    if db is None:
        return None
    try:
        user = db["users"].find_one({}, {"_id": 1})
        if user:
            return user["_id"]
    except Exception:
        pass
    return None

DEFAULT_SEARCH_CONFIG = {
    # Neutral defaults: every user sets their own roles, locations and instructions.
    # A provider with no role configured is skipped by the scraper pipeline.
    "selectedSources": {
        "linkedin": True,
        "indeed": False,
        "hirist": True,
        "naukri": True,
        "wellfound": False,
        "greenhouse": False,
    },
    "autoApply": False,
    "providers": {
        "linkedin": {
            "isEnabled": True,
            "minScore": 80,
            "llmModel": "openai/gpt-oss-120b",
            "searches": [
                {
                    "role": "",
                    "location": "",
                    "salaryMin": "",
                    "salaryCurrency": "INR",
                    "salaryPeriod": "Monthly",
                    "workMode": ["1", "2", "3"],
                    "customInstructions": "",
                    "llmModel": "openai/gpt-oss-120b"
                }
            ],
            "role": "",
            "location": "",
            "salaryMin": "",
            "salaryCurrency": "INR",
            "salaryPeriod": "Monthly",
            "workMode": "1,2,3",
            "customInstructions": "",
            "customUrl": "",
            "resumeLink": ""
        },
        "indeed": {
            "isEnabled": False,
            "searches": [
                {
                    "role": "",
                    "location": "",
                    "workMode": "Remote",
                    "salaryMin": "",
                    "salaryCurrency": "INR",
                    "salaryPeriod": "Monthly",
                    "customInstructions": "",
                    "llmModel": "openai/gpt-oss-120b"
                }
            ],
            "role": "",
            "location": "",
            "fromage": "1",
            "radius": "50",
            "customUrl": "",
            "salaryMin": "",
            "salaryCurrency": "INR",
            "salaryPeriod": "Monthly",
            "customInstructions": "",
            "minScore": 75,
            "llmModel": "openai/gpt-oss-120b"
        },
        "hirist": {
            "isEnabled": True,
            "role": "",
            "location": "",
            "minexp": "",
            "maxexp": "",
            "posting": "3",
            "workMode": "All",
            "customUrl": "",
            "salaryMin": "",
            "salaryCurrency": "INR",
            "salaryPeriod": "Yearly",
            "customInstructions": "",
            "minScore": 75,
            "llmModel": "openai/gpt-oss-120b",
            "resumeLink": ""
        },
        "naukri": {
            "isEnabled": True,
            "role": "",
            "location": "",
            "experience": "",
            "jobAge": "3",
            "workMode": "All",
            "maxJobs": 60,
            "salaryMin": "",
            "salaryCurrency": "INR",
            "salaryPeriod": "Yearly",
            "customInstructions": "",
            "minScore": 75,
            "llmModel": "openai/gpt-oss-120b"
        },
        "greenhouse": {
            "isEnabled": False,
            "role": "",
            "location": "",
            "datePosted": "past_ten_days",
            "salaryBucket": "",
            "workTypes": ["remote", "hybrid"],
            "employmentTypes": ["full_time"],
            "customUrl": "",
            "maxJobs": 30,
            "salaryMin": "",
            "salaryCurrency": "USD",
            "salaryPeriod": "Yearly",
            "customInstructions": "",
            "minScore": 75,
            "llmModel": "openai/gpt-oss-120b"
        }
    }
}

def get_user_search_config(user_id=None, db=None) -> dict:
    """
    Retrieves the user's search and scraper configurations from MongoDB (user_search_configs collection).
    Falls back to DEFAULT_SEARCH_CONFIG if not connected or unconfigured.
    """
    if db is None:
        db = get_db()
    if db is None:
        return DEFAULT_SEARCH_CONFIG

    try:
        coll = db["user_search_configs"]
        doc = None
        if user_id:
            doc = coll.find_one({"userId": user_id})
        else:
            primary_id = get_primary_user_id(db)
            if primary_id:
                doc = coll.find_one({"userId": primary_id})
            if not doc:
                doc = coll.find_one({"isDefault": True}) or coll.find_one({})

        if doc:
            if "_id" in doc:
                doc["_id"] = str(doc["_id"])
            if "userId" in doc and doc["userId"]:
                doc["userId"] = str(doc["userId"])
            return doc
    except Exception as e:
        print(f"[Warning] Failed to fetch user_search_configs from MongoDB: {e}")

    return DEFAULT_SEARCH_CONFIG

def normalize_company_name(name):
    if not name:
        return ""
    # Drop parenthetical qualifiers such as "(A Unit of Shivaay)" before normalizing
    clean = re.sub(r'\([^)]*\)?', ' ', str(name))
    if not clean.strip():
        clean = str(name)
    clean = re.sub(r'[\(\)\,\.\-\_]', ' ', clean)
    clean = re.sub(r'\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b', '', clean, flags=re.IGNORECASE)
    clean = ' '.join(clean.split()).lower()
    return clean

def check_job_exists(title, company, date_posted=None, ref_url=None, db=None):
    """
    Checks if a job already exists in the database based on:
    1. ReferenceURL match
    2. (Title + Company + date_posted) match
    3. (Title + Company) if date_posted is None or matches today
    """
    if db is None:
        db = get_db()
    if db is None:
        return False
        
    jobs_coll = db["jobs"]
    if ref_url:
        existing = jobs_coll.find_one({"$or": [{"ReferenceURL": ref_url}, {"url": ref_url}]})
        if existing:
            return True
            
    norm_comp = normalize_company_name(company)
    query = {
        "$and": [
            {"Title": {"$regex": f"^{re.escape(title.strip())}$", "$options": "i"}},
            {"$or": [
                {"Company": {"$regex": f"^{re.escape(company.strip())}$", "$options": "i"}},
                {"normalized_company": norm_comp}
            ]}
        ]
    }
    if date_posted:
        query["$and"].append({"$or": [{"DatePosted": date_posted}, {"date_posted": date_posted}]})
        
    existing = jobs_coll.find_one(query)
    return existing is not None

def upsert_scraped_job(job_data: dict, user_id=None, db=None) -> tuple:
    """
    Safely inserts or updates a scraped job in MongoDB with deduplication.

    A re-scrape of a job that already exists only refreshes the scrape fields (title, company, location,
    description, salary, dates, source, URL). Workflow state (Status, autoApplied, outreach/contact fields)
    is never reset; Score/reasoning are refreshed only while the job is still "Filtered".
    Keys starting with "_" (e.g. the scraper's "_target" settings) are never stored.
    Returns (is_new: bool, job_doc: dict)
    """
    if db is None:
        db = get_db()
    if db is None:
        return False, job_data

    if user_id is None:
        user_id = get_primary_user_id(db)

    job_data = {k: v for k, v in job_data.items() if not str(k).startswith("_")}
    jobs_coll = db["jobs"]
    title = (job_data.get("Title") or "").strip()
    # An unknown company stays unset (never "") so callers can tell it is missing
    company = (job_data.get("Company") or "").strip() or None
    norm_company = normalize_company_name(company) if company else None
    ref_url = job_data.get("ReferenceURL") or job_data.get("url") or f"{company or 'unknown'}_{title}"
    date_posted = job_data.get("DatePosted") or job_data.get("date_posted") or datetime.utcnow().strftime('%Y-%m-%d')
    now = datetime.utcnow()

    # Fields a scrape owns: refreshed on every upsert
    scrape_fields = {
        "Title": title,
        "Location": job_data.get("Location", ""),
        "Description": job_data.get("Description", ""),
        "Salary": job_data.get("Salary", ""),
        "Source": job_data.get("Source", "linkedin"),
        "ReferenceURL": ref_url,
        "DatePosted": date_posted,
        "date_posted": date_posted,
        "updated_at": now,
    }
    if job_data.get("DatePostedRaw"):
        scrape_fields["DatePostedRaw"] = job_data["DatePostedRaw"]
    if company:
        # Left out when unknown so an update never erases a company learned earlier
        scrape_fields["Company"] = company
        scrape_fields["normalized_company"] = norm_company
    score_fields = {"Score": job_data.get("Score", 0), "reasoning": job_data.get("reasoning", "")}

    # Check if existing (dedupe within the same user only; another user's copy is a separate record)
    match_clauses = [{"ReferenceURL": ref_url}]
    if company:
        match_clauses.append({"$and": [
            {"Title": {"$regex": f"^{re.escape(title)}$", "$options": "i"}},
            {"$or": [
                {"Company": {"$regex": f"^{re.escape(company)}$", "$options": "i"}},
                {"normalized_company": norm_company}
            ]},
            {"$or": [{"DatePosted": date_posted}, {"date_posted": date_posted}]}
        ]})
    existing_query = {"$or": match_clauses}
    if user_id:
        existing_query["userId"] = user_id
    existing = jobs_coll.find_one(existing_query)

    if existing:
        set_fields = dict(scrape_fields)
        if (existing.get("Status") or "Filtered") == "Filtered":
            set_fields.update(score_fields)
        if job_data.get("ContactEmail") and not existing.get("ContactEmail"):
            set_fields["ContactEmail"] = job_data["ContactEmail"]
        jobs_coll.update_one({"_id": existing["_id"]}, {"$set": set_fields})
        doc = dict(existing)
        doc.update(set_fields)
        return False, doc

    set_fields = dict(scrape_fields)
    set_fields.update(score_fields)
    on_insert = {
        "Status": job_data.get("Status", "Filtered"),
        "autoApplied": job_data.get("autoApplied", False),
        "ContactEmail": job_data.get("ContactEmail", ""),
        "created_at": now,
    }
    upsert_filter = {"ReferenceURL": ref_url}
    if user_id:
        upsert_filter["userId"] = user_id
        on_insert["userId"] = user_id
    res = jobs_coll.update_one(upsert_filter, {"$set": set_fields, "$setOnInsert": on_insert}, upsert=True)
    doc = dict(set_fields)
    doc.update(on_insert)
    if getattr(res, "upserted_id", None) is not None:
        doc["_id"] = res.upserted_id
        return True, doc
    # A concurrent writer created it between find_one and update_one
    existing = jobs_coll.find_one(upsert_filter) or {}
    doc["_id"] = existing.get("_id")
    return False, doc

def sync_jobs_from_json(json_file_path="frontend_jobs.json", user_id=None):
    """Syncs frontend_jobs.json into MongoDB jobs collection."""
    db = get_db()
    if db is None or not os.path.exists(json_file_path):
        return 0
    
    if user_id is None:
        user_id = get_primary_user_id(db)

    try:
        with open(json_file_path, "r", encoding="utf-8") as f:
            jobs = json.load(f)
        
        count = 0
        for job in jobs:
            is_new, _ = upsert_scraped_job(job, user_id=user_id, db=db)
            count += 1
            
        print(f"Synced {count} jobs into MongoDB collection 'jobs'.")
        return count
    except Exception as e:
        print(f"Error syncing jobs to MongoDB: {e}")
        return 0

def update_job_status(ref_url, status, score=None, error=None, extra_data=None, user_id=None):
    """Updates status, score, and error message for a specific job in MongoDB.
    Pass user_id to only touch that user's copy of the job."""
    db = get_db()
    if db is None or not ref_url:
        return False
    try:
        jobs_coll = db["jobs"]
        update_fields = {
            "Status": status,
            "updated_at": datetime.utcnow()
        }
        if score is not None:
            update_fields["Score"] = score
        if error is not None:
            update_fields["Error"] = error
        elif status in ["Completed", "Processing"]:
            update_fields["Error"] = None
            
        if extra_data and isinstance(extra_data, dict):
            update_fields.update(extra_data)
            
        job_filter = {"$or": [{"ReferenceURL": ref_url}, {"url": ref_url}]}
        if user_id:
            job_filter["userId"] = user_id
        jobs_coll.update_one(job_filter, {"$set": update_fields}, upsert=True)
        return True
    except Exception as e:
        print(f"Error updating job status in MongoDB: {e}")
        return False

def record_sent_email(ref_url, email_address, jobs_file_path="frontend_jobs.json", user_id=None):
    """Records a sent email address for a specific job in MongoDB and frontend_jobs.json to prevent duplicate sends.
    Pass user_id to only touch that user's copy of the job."""
    if not ref_url or not email_address:
        return False
    email_clean = email_address.strip().lower()

    # 1. Update MongoDB
    db = get_db()
    if db is not None:
        try:
            jobs_coll = db["jobs"]
            job_filter = {"$or": [{"ReferenceURL": ref_url}, {"url": ref_url}, {"JobId": ref_url}]}
            if user_id:
                job_filter["userId"] = user_id
            jobs_coll.update_one(
                job_filter,
                {"$addToSet": {"sent_emails": email_clean}, "$set": {"lastOutreachDate": datetime.utcnow()}}
            )
        except Exception as e:
            print(f"Error recording sent email in MongoDB: {e}")
            
    # 2. Update frontend_jobs.json
    if os.path.exists(jobs_file_path):
        try:
            with open(jobs_file_path, 'r', encoding='utf-8') as f:
                jobs = json.load(f)
            for j in jobs:
                j_url = j.get("ReferenceURL") or j.get("ReferenceUrl") or j.get("url") or j.get("JobId")
                if j_url == ref_url or j.get("JobId") == ref_url:
                    sent_list = j.get("sent_emails", [])
                    if not isinstance(sent_list, list):
                        sent_list = []
                    if email_clean not in [e.lower() for e in sent_list]:
                        sent_list.append(email_clean)
                    j["sent_emails"] = sent_list
                    break
            with open(jobs_file_path, 'w', encoding='utf-8') as f:
                json.dump(jobs, f, indent=2, ensure_ascii=False)
        except Exception as e:
            print(f"Error recording sent email in {jobs_file_path}: {e}")
            
    return True

def is_email_already_sent(ref_url, email_address, jobs_file_path="frontend_jobs.json"):
    """Checks if an email has already been sent to email_address for a specific job."""
    if not ref_url or not email_address:
        return False
    email_clean = email_address.strip().lower()
    
    # Check MongoDB first
    db = get_db()
    if db is not None:
        try:
            jobs_coll = db["jobs"]
            doc = jobs_coll.find_one({
                "$or": [{"ReferenceURL": ref_url}, {"url": ref_url}, {"JobId": ref_url}],
                "sent_emails": email_clean
            })
            if doc:
                return True
        except Exception:
            pass
            
    # Fallback check in frontend_jobs.json
    if os.path.exists(jobs_file_path):
        try:
            with open(jobs_file_path, 'r', encoding='utf-8') as f:
                jobs = json.load(f)
            for j in jobs:
                j_url = j.get("ReferenceURL") or j.get("ReferenceUrl") or j.get("url") or j.get("JobId")
                if j_url == ref_url or j.get("JobId") == ref_url:
                    sent_list = j.get("sent_emails", [])
                    if isinstance(sent_list, list) and email_clean in [e.lower() for e in sent_list]:
                        return True
        except Exception:
            pass
            
    return False

def upsert_hr_contacts(contacts_list, user_id=None):
    """Upserts HR contacts into hr_contacts collection without dropping any valid record."""
    db = get_db()
    if db is None or not contacts_list:
        return 0
    
    if user_id is None:
        user_id = get_primary_user_id(db)

    contacts_coll = db["hr_contacts"]
    count = 0
    for contact in contacts_list:
        linkedin_url = (contact.get("linkedinUrl") or "").strip()
        pro_email = (contact.get("proEmail") or "").strip()
        linkedin_email = (contact.get("linkedinEmail") or "").strip()
        first_name = (contact.get("firstName") or "").strip()
        last_name = (contact.get("lastName") or "").strip()
        company = (contact.get("company_name") or "").strip()
        job_title = (contact.get("job_title") or contact.get("occupation") or "").strip()
        norm_company = normalize_company_name(company)
        
        # Build query priority to find existing contact or insert new record
        query = {}
        if user_id:
            query["userId"] = user_id
            contact["userId"] = user_id

        if linkedin_url:
            query["linkedinUrl"] = linkedin_url
        elif pro_email:
            query["proEmail"] = pro_email
        elif linkedin_email:
            query["linkedinEmail"] = linkedin_email
        elif first_name and company:
            query["firstName"] = first_name
            query["company_name"] = company
        elif company and job_title:
            query["company_name"] = company
            query["job_title"] = job_title
        elif first_name or last_name:
            query["firstName"] = first_name
            query["lastName"] = last_name
        else:
            # Fallback query so 100% of records are preserved in MongoDB
            query["company_name"] = company
            query["firstName"] = first_name
            query["proEmail"] = pro_email
            
        if not contact.get("status"):
            contact["status"] = "OUTREACH_SENT" if contact.get("emailSent") == "Yes" else "HR_SCANNED"
        if not contact.get("tags"):
            t_list = ["HR_SCANNED"]
            if contact.get("verificationStatus") == "deliverable":
                t_list.append("SMTP_VERIFIED")
            elif contact.get("isCatchAll"):
                t_list.append("CATCH_ALL_DOMAIN")
            if contact.get("emailSent") == "Yes":
                t_list.append("OUTREACH_SENT")
            contact["tags"] = t_list

        contact["normalized_company"] = norm_company
        contact["updated_at"] = datetime.utcnow()
        
        contacts_coll.update_one(query, {"$set": contact}, upsert=True)
        count += 1
        
    return count

def is_email_attempted_or_failed(email, max_attempts=3):
    """Checks if an email attempt has reached max failed retries."""
    db = get_db()
    if db is None or not email:
        return False
    
    attempts_coll = db["attempted_emails"]
    record = attempts_coll.find_one({"email": email.strip().lower()})
    if record:
        if record.get("status") == "failed" and record.get("attempt_count", 0) >= max_attempts:
            return True
        if record.get("status") == "verified":
            return True
    return False

def record_email_attempt(email, status="attempted", reason=""):
    """Records or updates email attempt status."""
    db = get_db()
    if db is None or not email:
        return
    
    email_clean = email.strip().lower()
    attempts_coll = db["attempted_emails"]
    existing = attempts_coll.find_one({"email": email_clean})
    
    attempts_coll.update_one(
        {"email": email_clean},
        {
            "$set": {
                "email": email_clean,
                "status": status,
                "reason": reason,
                "last_attempt": datetime.utcnow()
            },
            "$inc": {"attempt_count": 1}
        },
        upsert=True
    )

def get_job_hr_relations():
    """Queries relational mapping between jobs and HR contacts based on normalized company name."""
    db = get_db()
    if db is None:
        return []
    
    jobs = list(db["jobs"].find({}, {"_id": 0}))
    contacts = list(db["hr_contacts"].find({}, {"_id": 0}))
    
    # Map contacts by normalized company name
    contacts_by_company = {}
    for c in contacts:
        nc = c.get("normalized_company")
        if nc:
            if nc not in contacts_by_company:
                contacts_by_company[nc] = []
            contacts_by_company[nc].append(c)
            
    relations = []
    for j in jobs:
        nc = j.get("normalized_company")
        matched_hrs = []
        if nc and nc in contacts_by_company:
            matched_hrs = contacts_by_company[nc]
        else:
            # Try sub-string matching
            for c_norm, hr_list in contacts_by_company.items():
                if nc and c_norm and (nc in c_norm or c_norm in nc) and len(nc) > 3 and len(c_norm) > 3:
                    matched_hrs.extend(hr_list)
                    
        relations.append({
            "job": j,
            "matched_hr_count": len(matched_hrs),
            "hr_contacts": matched_hrs
        })
        
    return relations

def log_activity(activity_type, title, description, metadata=None, color="emerald", tags=None, user_id=None):
    """Logs an activity event to activity_logs collection with explicit status and tags."""
    db = get_db()
    if db is None:
        return None
    
    if user_id is None:
        user_id = get_primary_user_id(db)

    now = datetime.utcnow()
    date_str = now.strftime("%Y-%m-%d")
    
    meta = metadata or {}
    derived_tags = tags or meta.get("tags") or []
    if not derived_tags:
        if activity_type == "EMAIL_SENT":
            derived_tags = ["OUTREACH_SENT"]
        elif activity_type == "HR_ENRICHED":
            derived_tags = ["HR_SCANNED", "CANARY_CHECKED", "CATCH_ALL_TESTED"]
        elif activity_type == "JOB_SCRAPED":
            derived_tags = ["JOB_SCRAPED", "INDEED_ACTIVE", "RELATIONS_SYNCD"]
        else:
            derived_tags = [activity_type]
            
    meta["tags"] = derived_tags

    doc = {
        "type": activity_type,
        "title": title,
        "description": description,
        "status": meta.get("status", activity_type),
        "tags": derived_tags,
        "metadata": meta,
        "color": color,
        "timestamp": now,
        "date_str": date_str
    }
    if user_id:
        doc["userId"] = user_id
    
    res = db["activity_logs"].insert_one(doc)
    return str(res.inserted_id)

def record_email_sent_for_contact(email, job_title, company, subject, message_id=""):
    """Updates hr_contacts record and logs activity when an email is sent."""
    db = get_db()
    if not email:
        return
        
    email_clean = email.strip().lower()
    now = datetime.utcnow()
    now_str = now.strftime("%Y-%m-%d %H:%M:%S")
    date_str = now.strftime("%Y-%m-%d")
    
    sent_entry = {
        "jobTitle": job_title,
        "company": company,
        "subject": subject,
        "messageId": message_id,
        "sentAt": now_str,
        "date": date_str
    }
    
    if db is not None:
        # 1. Update hr_contacts with status and tags in MongoDB
        db["hr_contacts"].update_many(
            {"$or": [{"proEmail": email_clean}, {"linkedinEmail": email_clean}]},
            {
                "$set": {
                    "emailSent": "Yes",
                    "status": "OUTREACH_SENT",
                    "lastEmailSentDate": date_str,
                    "lastEmailSentTimestamp": now_str
                },
                "$addToSet": {
                    "tags": {"$each": ["OUTREACH_SENT"]}
                },
                "$push": {
                    "sentEmailsHistory": sent_entry
                }
            }
        )
        
        # 2. Update jobs if company matches
        norm_company = normalize_company_name(company)
        if norm_company:
            db["jobs"].update_many(
                {"normalized_company": norm_company},
                {
                    "$set": {"lastOutreachDate": date_str, "status": "Outreach Sent"},
                    "$addToSet": {"tags": {"$each": ["OUTREACH_SENT", "HR_MATCHED"]}}
                }
            )
            
        # 3. Log Activity
        log_activity(
            activity_type="EMAIL_SENT",
            title=f"Email sent to {email}",
            description=f"Sent outreach email for '{job_title}' at {company}. Subject: {subject}",
            metadata={
                "recipientEmail": email,
                "company": company,
                "jobTitle": job_title,
                "subject": subject,
                "messageId": message_id,
                "tags": ["OUTREACH_SENT", company.upper()]
            },
            color="emerald"
        )

if __name__ == "__main__":
    print(f"MongoDB Connected: {is_connected()}")
    if is_connected():
        synced = sync_jobs_from_json()
        print(f"Jobs Synced: {synced}")
