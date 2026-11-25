import os
import json
import re
import sys
import ssl

# Safe print patch for Windows console encoding issues
_original_print = print
def print(*args, **kwargs):
    try:
        _original_print(*args, **kwargs)
    except UnicodeEncodeError:
        enc = sys.stdout.encoding or 'utf-8'
        safe_args = []
        for arg in args:
            if isinstance(arg, str):
                safe_args.append(arg.encode(enc, errors='replace').decode(enc))
            else:
                safe_args.append(arg)
        _original_print(*safe_args, **kwargs)

import imaplib
import email
from email.header import decode_header
from email.utils import parseaddr
from datetime import datetime, timedelta
import requests
from pymongo import MongoClient

# Load environment variables
from dotenv import load_dotenv
load_dotenv()

# Add parent or current folder db import path
from mongo_client import get_db, normalize_company_name, get_primary_user_id

# Default Ollama / local LLM settings
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "email_config.json")

def load_email_config():
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"Error loading email config: {e}")
    return {}

def save_email_config(config):
    try:
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(config, f, indent=2)
        return True
    except Exception as e:
        print(f"Error saving email config: {e}")
        return False

# Telegram Notifier
def send_telegram_alert(text):
    config = load_email_config()
    tg_config = config.get("telegram", {})
    bot_token = tg_config.get("botToken") or os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = tg_config.get("chatId") or os.getenv("TELEGRAM_CHAT_ID")
    
    if not bot_token or not chat_id:
        print("Telegram configuration missing. Skipping telegram notification.")
        return False
        
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML"
    }
    try:
        response = requests.post(url, json=payload, timeout=10)
        if response.status_code == 200:
            print("Telegram alert sent successfully.")
            return True
        else:
            print(f"Telegram API responded with error: {response.text}")
            return False
    except Exception as e:
        print(f"Failed to send Telegram alert: {e}")
        return False

# Gmail API OAuth Helper
def get_gmail_service_from_tokens(config):
    oauth_config = config.get("oauth2", {})
    access_token = oauth_config.get("accessToken")
    refresh_token = oauth_config.get("refreshToken")
    client_id = oauth_config.get("clientId") or os.getenv("GOOGLE_CLIENT_ID")
    client_secret = oauth_config.get("clientSecret") or os.getenv("GOOGLE_CLIENT_SECRET")
    
    if not access_token:
        return None
        
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build
    from google.auth.transport.requests import Request
    
    creds = Credentials(
        token=access_token,
        refresh_token=refresh_token,
        client_id=client_id,
        client_secret=client_secret,
        token_uri="https://oauth2.googleapis.com/token"
    )
    
    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
            # Save refreshed tokens
            config["oauth2"]["accessToken"] = creds.token
            save_email_config(config)
            print("Google OAuth access token refreshed.")
        except Exception as e:
            print(f"Failed to refresh Google OAuth token: {e}")
            return None
            
    try:
        service = build("gmail", "v1", credentials=creds)
        return service
    except Exception as e:
        print(f"Failed to build Gmail service: {e}")
        return None

# IMAP Connection Fetcher
def fetch_emails_via_imap():
    config = load_email_config()
    if not config or config.get("authMode", "imap") != "imap":
        print("IMAP mode not active or configuration missing.")
        return []
        
    email_address = config.get("email")
    password = config.get("password")
    imap_host = config.get("host") or "imap.gmail.com"
    
    # Adjust SMTP host to IMAP host if Gmail/Outlook defaults
    if "gmail.com" in imap_host:
        imap_host = "imap.gmail.com"
    elif "outlook.com" in imap_host or "office365" in imap_host:
        imap_host = "outlook.office365.com"
        
    if not email_address or not password:
        print("IMAP email or app password not configured.")
        return []
        
    print(f"Connecting to IMAP inbox for {email_address} on {imap_host}...")
    fetched_messages = []
    
    try:
        # Connect to IMAP
        mail = imaplib.IMAP4_SSL(imap_host, 993)
        mail.login(email_address, password)
        mail.select("inbox")
        
        # Poll emails in the last 5 days
        date_since = (datetime.now() - timedelta(days=5)).strftime("%d-%b-%Y")
        status, messages = mail.search(None, f'(SINCE "{date_since}")')
        
        if status != "OK":
            print("Failed to search IMAP inbox.")
            return []
            
        message_ids = messages[0].split()
        print(f"Found {len(message_ids)} emails in the last 5 days via IMAP.")
        
        db = get_db()
        
        # Iterate in reverse order (newest first)
        for msg_id in reversed(message_ids):
            # Check if already processed
            status, data = mail.fetch(msg_id, "(UID)")
            uid = msg_id.decode()
            if status == "OK" and data[0]:
                uid_match = re.search(r'UID\s+(\d+)', data[0].decode())
                if uid_match:
                    uid = uid_match.group(1)
                    
            status, msg_data = mail.fetch(msg_id, "(RFC822)")
            if status != "OK" or not msg_data:
                continue
                
            raw_email = msg_data[0][1]
            msg = email.message_from_bytes(raw_email)
            
            message_id_header = msg.get("Message-ID", "")
            if not message_id_header:
                message_id_header = f"imap_uid_{uid}"
                
            # If already processed, skip
            if db is not None:
                existing = db["received_emails"].find_one({"messageId": message_id_header})
                if existing:
                    continue
                    
            # Decode subject
            subject_header = msg.get("Subject", "")
            subject = ""
            if subject_header:
                decoded = decode_header(subject_header)
                for part, encoding in decoded:
                    if isinstance(part, bytes):
                        subject += part.decode(encoding or "utf-8", errors="ignore")
                    else:
                        subject += part
                        
            # Decode From
            from_header = msg.get("From", "")
            from_name, from_email = parseaddr(from_header)
            
            # Extract date
            date_header = msg.get("Date", "")
            date_parsed = datetime.now()
            if date_header:
                try:
                    date_tuple = email.utils.parsedate_to_datetime(date_header)
                    date_parsed = date_tuple.replace(tzinfo=None)
                except Exception:
                    pass
                    
            # Extract body
            body = ""
            if msg.is_multipart():
                for part in msg.walk():
                    content_type = part.get_content_type()
                    content_disposition = str(part.get("Content-Disposition"))
                    
                    if content_type == "text/plain" and "attachment" not in content_disposition:
                        try:
                            body = part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8", errors="ignore")
                            break
                        except Exception:
                            pass
                    elif content_type == "text/html" and not body:
                        try:
                            body = part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8", errors="ignore")
                        except Exception:
                            pass
            else:
                try:
                    body = msg.get_payload(decode=True).decode(msg.get_content_charset() or "utf-8", errors="ignore")
                except Exception:
                    pass
                    
            # HTML stripping if body is HTML
            if "<html" in body.lower() or "<div" in body.lower():
                # Simple regex-based HTML tag removal for LLM brevity
                body_clean = re.sub(r'<style.*?>.*?</style>', '', body, flags=re.DOTALL | re.IGNORECASE)
                body_clean = re.sub(r'<script.*?>.*?</script>', '', body_clean, flags=re.DOTALL | re.IGNORECASE)
                body_clean = re.sub(r'<[^>]+>', ' ', body_clean)
                body_clean = ' '.join(body_clean.split())
            else:
                body_clean = body
                
            fetched_messages.append({
                "messageId": message_id_header,
                "threadId": msg.get("Thread-ID", message_id_header),
                "inReplyTo": msg.get("In-Reply-To", ""),
                "references": msg.get("References", ""),
                "fromAddress": from_email,
                "fromName": from_name,
                "subject": subject,
                "dateReceived": date_parsed,
                "bodySnippet": body_clean[:2000] # Limit size for LLM evaluation
            })
            
        mail.close()
        mail.logout()
    except Exception as e:
        print(f"IMAP polling error: {e}")
        
    return fetched_messages

# Gmail API Fetcher
def fetch_emails_via_gmail_api():
    config = load_email_config()
    if not config or config.get("authMode", "imap") != "oauth2":
        return []
        
    service = get_gmail_service_from_tokens(config)
    if not service:
        print("Gmail OAuth service not authorized.")
        return []
        
    print("Fetching unread/recent messages via Gmail API...")
    fetched_messages = []
    db = get_db()
    
    try:
        # Search for message threads matching job inquiries (e.g. within 5 days)
        # Gmail query syntax
        query = "newer_than:5d"
        results = service.users().messages().list(userId="me", q=query).execute()
        messages = results.get("messages", [])
        
        print(f"Found {len(messages)} recent emails via Gmail API.")
        
        for m in messages:
            msg_id = m["id"]
            thread_id = m["threadId"]
            
            # Check if processed
            if db is not None:
                existing = db["received_emails"].find_one({"messageId": msg_id})
                if existing:
                    continue
                    
            # Get full message content
            msg_details = service.users().messages().get(userId="me", id=msg_id, format="full").execute()
            
            payload = msg_details.get("payload", {})
            headers = payload.get("headers", [])
            
            subject = ""
            from_header = ""
            message_id_header = msg_id
            in_reply_to = ""
            references = ""
            date_str = ""
            
            for h in headers:
                name = h["name"].lower()
                if name == "subject":
                    subject = h["value"]
                elif name == "from":
                    from_header = h["value"]
                elif name == "message-id":
                    message_id_header = h["value"]
                elif name == "in-reply-to":
                    in_reply_to = h["value"]
                elif name == "references":
                    references = h["value"]
                elif name == "date":
                    date_str = h["value"]
                    
            from_name, from_email = parseaddr(from_header)
            
            date_parsed = datetime.now()
            if date_str:
                try:
                    # Parse gmail date format
                    date_tuple = email.utils.parsedate_to_datetime(date_str)
                    date_parsed = date_tuple.replace(tzinfo=None)
                except Exception:
                    pass
                    
            # Extract body
            body = ""
            parts = [payload]
            while parts:
                part = parts.pop()
                if part.get("parts"):
                    parts.extend(part.get("parts"))
                mime_type = part.get("mimeType", "")
                body_data = part.get("body", {}).get("data", "")
                
                if mime_type == "text/plain" and body_data:
                    import base64
                    try:
                        body = base64.urlsafe_b64decode(body_data.encode()).decode("utf-8", errors="ignore")
                        break
                    except Exception:
                        pass
                elif mime_type == "text/html" and body_data and not body:
                    import base64
                    try:
                        body = base64.urlsafe_b64decode(body_data.encode()).decode("utf-8", errors="ignore")
                    except Exception:
                        pass
                        
            # Clean HTML
            if "<html" in body.lower() or "<div" in body.lower():
                body_clean = re.sub(r'<style.*?>.*?</style>', '', body, flags=re.DOTALL | re.IGNORECASE)
                body_clean = re.sub(r'<script.*?>.*?</script>', '', body_clean, flags=re.DOTALL | re.IGNORECASE)
                body_clean = re.sub(r'<[^>]+>', ' ', body_clean)
                body_clean = ' '.join(body_clean.split())
            else:
                body_clean = body
                
            fetched_messages.append({
                "messageId": message_id_header,
                "gmail_id": msg_id,
                "threadId": thread_id,
                "inReplyTo": in_reply_to,
                "references": references,
                "fromAddress": from_email,
                "fromName": from_name,
                "subject": subject,
                "dateReceived": date_parsed,
                "bodySnippet": body_clean[:2000]
            })
            
    except Exception as e:
        print(f"Gmail API polling error: {e}")
        
    return fetched_messages

# Apply Processed Label to Gmail Message
def apply_gmail_label(message_id):
    config = load_email_config()
    if config.get("authMode") != "oauth2":
        return False
        
    service = get_gmail_service_from_tokens(config)
    if not service:
        return False
        
    try:
        # 1. Check if AI-Job-Hunt/Processed label exists, otherwise create it
        labels_results = service.users().labels().list(userId="me").execute()
        labels = labels_results.get("labels", [])
        
        target_label_name = "AI-Job-Hunt/Processed"
        label_id = None
        for l in labels:
            if l["name"].lower() == target_label_name.lower():
                label_id = l["id"]
                break
                
        if not label_id:
            label_body = {
                "name": target_label_name,
                "labelListVisibility": "labelShow",
                "messageListVisibility": "show",
                "type": "user"
            }
            new_label = service.users().labels().create(userId="me", body=label_body).execute()
            label_id = new_label["id"]
            print(f"Created Gmail label: {target_label_name}")
            
        # 2. Apply label to message
        service.users().messages().batchModify(
            userId="me",
            body={
                "ids": [message_id],
                "addLabelIds": [label_id],
                "removeLabelIds": []
            }
        ).execute()
        print(f"Applied Gmail label to message {message_id}")
        return True
    except Exception as e:
        print(f"Failed to apply Gmail label: {e}")
        return False

SYSTEM_NOTIFICATION_DOMAINS = [
    "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "aol.com",
    "google.com", "accounts.google.com", "notifications.google.com", "support.google.com",
    "cloudinary.com", "privy.io", "ollama.com", "github.com", "apple.com", "microsoft.com",
    "stripe.com", "paypal.com", "slack.com", "zoom.us"
]

# Context / Thread Matching Engine
def match_email_to_job(email_data):
    db = get_db()
    if db is None:
        return None
        
    from_email = email_data["fromAddress"].strip().lower()
    subject = email_data["subject"].strip().lower()
    in_reply_to = email_data.get("inReplyTo", "").strip().lower()
    references = email_data.get("references", "").strip().lower()
    
    # 1. Match by Message-ID or Thread References
    if in_reply_to or references:
        # Search hr_contacts sent_history to see if we reply to an outbound messageId
        contact = db["hr_contacts"].find_one({
            "sentEmailsHistory.messageId": {
                "$in": [in_reply_to, references]
            }
        })
        if contact:
            # Found contact, now lookup associated job
            job = db["jobs"].find_one({
                "$or": [
                    { "Company": contact.get("company_name") },
                    { "normalized_company": contact.get("normalized_company") }
                ]
            })
            if job:
                print(f"Matched {from_email} to job '{job['Title']}' via In-Reply-To Message ID.")
                return job
                
    # 2. Match by email address from HR Contacts
    contact = db["hr_contacts"].find_one({
        "$or": [
            { "proEmail": from_email },
            { "linkedinEmail": from_email }
        ]
    })
    if contact:
        job = db["jobs"].find_one({
            "$or": [
                { "Company": contact.get("company_name") },
                { "normalized_company": contact.get("normalized_company") }
            ]
        })
        if job:
            print(f"Matched {from_email} to job '{job['Title']}' via HR Contact email.")
            return job
            
    # 3. Match by email domain (skipping generic & system notification domains)
    if "@" in from_email:
        domain = from_email.split("@")[1]
        if domain not in SYSTEM_NOTIFICATION_DOMAINS and not any(domain.endswith("." + d) for d in SYSTEM_NOTIFICATION_DOMAINS):
            # Match domain against recruiter emails in database
            contact = db["hr_contacts"].find_one({
                "$or": [
                    { "proEmail": {"$regex": f"@{re.escape(domain)}$", "$options": "i"} },
                    { "linkedinEmail": {"$regex": f"@{re.escape(domain)}$", "$options": "i"} }
                ]
            })
            if contact:
                job = db["jobs"].find_one({
                    "$or": [
                        { "Company": contact.get("company_name") },
                        { "normalized_company": contact.get("normalized_company") }
                    ]
                })
                if job:
                    print(f"Matched {from_email} to job '{job['Title']}' via HR Contact email domain @{domain}.")
                    return job
                    
            # Or match domain against jobs ReferenceURL or company name only if subject contains job-related context
            is_job_context = any(term in subject for term in ["re:", "interview", "application", "position", "role", "candidate", "job", "hiring"])
            normalized_domain = normalize_company_name(domain.split(".")[0])
            generic_keywords = ["info", "jobs", "mail", "email", "team", "support", "help", "careers", "talent", "recruiting", "recruit", "noreply", "no-reply"]
            if is_job_context and len(normalized_domain) >= 3 and normalized_domain not in generic_keywords:
                job = db["jobs"].find_one({
                    "$or": [
                        { "normalized_company": normalized_domain },
                        { "ReferenceURL": {"$regex": re.escape(domain), "$options": "i"} }
                    ]
                })
                if job:
                    print(f"Matched {from_email} to job '{job['Title']}' via domain keyword '{normalized_domain}'.")
                    return job
                
    # 4. Fuzzy subject matching
    # E.g. "Software Developer Role" matches "Application for Software Developer Role"
    db_jobs = db["jobs"].find({"Status": "Outreach Sent"})
    for j in db_jobs:
        job_title = j.get("Title", "").lower()
        company = j.get("Company", "").lower()
        normalized_comp = j.get("normalized_company", "").lower()
        
        if not company:
            continue
            
        # Check if company name is in subject or sender name (using word boundaries!)
        company_pattern = rf"\b{re.escape(company)}\b"
        norm_comp_pattern = rf"\b{re.escape(normalized_comp)}\b" if normalized_comp else ""
        
        from_name = email_data["fromName"].lower()
        company_in_sender = (
            re.search(company_pattern, from_name) or 
            re.search(company_pattern, subject) or
            (norm_comp_pattern and (re.search(norm_comp_pattern, from_name) or re.search(norm_comp_pattern, subject)))
        )
        
        if company_in_sender:
            title_words = set(re.findall(r'\b\w{3,}\b', job_title))
            subject_words = set(re.findall(r'\b\w{3,}\b', subject))
            
            overlap = title_words.intersection(subject_words)
            if len(overlap) >= 1 or len(job_title) < 5:
                print(f"Matched {from_email} to job '{j['Title']}' at '{j['Company']}' via fuzzy subject match.")
                return j
            
    return None

# Rule-based Pre-Filter
def is_prefiltered_autoreply(email_data):
    subject = email_data["subject"].lower()
    body = email_data["bodySnippet"].lower()
    
    autoreply_patterns = [
        r"auto(?:matic)?\s*reply",
        r"out\s+of\s+office",
        r"vacation\s+alert",
        r"thank\s+you\s+for\s+applying",
        r"application\s+received",
        r"received\s+your\s+application",
        r"we\s+have\s+received\s+your\s+resume",
        r"noreply",
        r"no-reply"
    ]
    
    for pat in autoreply_patterns:
        if re.search(pat, subject) or (re.search(pat, body) and ("thank you for applying" in body or "application received" in body)):
            return True
            
    return False

def is_prefiltered_bounce(email_data):
    subject = email_data["subject"].lower()
    from_name = email_data.get("fromName", "").lower()
    from_address = email_data.get("fromAddress", "").lower()
    
    bounce_patterns = [
        r"delivery\s+status\s+notification",
        r"undeliverable",
        r"returned\s+mail",
        r"mail\s+delivery\s+failed",
        r"failure\s+notice",
        r"mailer-daemon"
    ]
    
    for pat in bounce_patterns:
        if re.search(pat, subject) or re.search(pat, from_name) or re.search(pat, from_address):
            return True
            
    return False

def is_prefiltered_system_noise(email_data):
    subject = email_data.get("subject", "").lower()
    from_address = email_data.get("fromAddress", "").lower()
    body = email_data.get("bodySnippet", "").lower()

    noise_patterns = [
        r"order\s+receipt",
        r"security\s+alert",
        r"verification\s+code",
        r"verify\s+your\s+email",
        r"password\s+reset",
        r"storage\s+warning",
        r"out\s+of.*storage",
        r"terms\s+of\s+service",
        r"privacy\s+policy\s+update",
        r"you\s+shared\s+some\s+google\s+account\s+data",
        r"welcome\s+back\s+to\s+google\s+one",
        r"confirm\s+your\s+subscription",
    ]
    for pat in noise_patterns:
        if re.search(pat, subject) or re.search(pat, body[:300]):
            return True

    if any(addr in from_address for addr in [
        "noreply-accounts@google.com",
        "googleplay-noreply@google.com",
        "googleone-noreply@google.com",
        "stitch-noreply@google.com",
        "google-noreply@google.com",
        "no-reply@privy.io",
        "no-reply@cloudinary.com",
        "notifications@github.com",
    ]):
        return True

    return False

# LLM Classification
def evaluate_email_with_llm(email_data, matched_job=None):
    job_info = ""
    if matched_job:
        job_info = (
            f"Active Application Details:\n"
            f"- Company: {matched_job.get('Company')}\n"
            f"- Role: {matched_job.get('Title')}\n"
            f"- URL: {matched_job.get('ReferenceURL')}\n"
        )
        
    system_prompt = (
        "You are an expert recruitment coordinator. Review the email body and subject line to determine if it is "
        "a genuine Job Offer, an Interview Invitation, a Rejection, or an Auto-reply/Update.\n\n"
        "Output ONLY a valid JSON object. Do not include markdown format wrappers. The JSON must contain these exact fields:\n"
        "- \"is_job_offer\": boolean (true ONLY if the company is extending a formal job offer / contract)\n"
        "- \"intent\": string (\"OFFER\", \"INTERVIEW_INVITE\", \"REJECTION\", \"OTHER_UPDATE\", \"AUTO_REPLY\")\n"
        "- \"confidence_score\": float (0.0 to 1.0 representing your classification certainty)\n"
        "- \"company_name\": string (the company name sending this reply, or null if unknown)\n"
        "- \"role_title\": string (the job role title mentioned, or null if unknown)\n"
        "- \"salary_mentioned\": string (e.g. \"$120,000\" or \"$50/hr\" if stated, or null)\n"
        "- \"deadline_to_respond\": string (ISO date format YYYY-MM-DD or timeframe if mentioned, or null)\n"
        "- \"summary\": string (a short 1-sentence summary of the email's key message or action item)\n"
    )
    
    user_content = (
        f"{job_info}\n"
        f"Incoming Email:\n"
        f"Sender: {email_data['fromName']} <{email_data['fromAddress']}>\n"
        f"Subject: {email_data['subject']}\n"
        f"Body:\n{email_data['bodySnippet']}\n"
    )
    
    payload = {
        "model": OLLAMA_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content}
        ],
        "format": "json",
        "stream": False
    }
    
    try:
        res = requests.post(OLLAMA_URL, json=payload, timeout=25)
        if res.status_code == 200:
            result = res.json()
            content = result["message"]["content"]
            # Clean possible markdown block formatting
            content_clean = content.replace("```json", "").replace("```", "").strip()
            parsed = json.loads(content_clean)
            return parsed
        else:
            print(f"Ollama API error: {res.text}")
    except Exception as e:
        print(f"Ollama parsing exception: {e}")
        
    # Fallback default evaluation
    return {
        "is_job_offer": False,
        "intent": "OTHER_UPDATE",
        "confidence_score": 0.5,
        "company_name": matched_job.get("Company") if matched_job else email_data.get("fromName"),
        "role_title": matched_job.get("Title") if matched_job else None,
        "salary_mentioned": None,
        "deadline_to_respond": None,
        "summary": "Email received from recruiter. Status updated."
    }

# Process Fetched Message
def process_message(msg):
    db = get_db()
    if db is None:
        return
        
    print(f"\nProcessing email from {msg['fromAddress']}: '{msg['subject']}'")
    
    # 1. Match to job application
    matched_job = match_email_to_job(msg)
    matched_job_id = matched_job["_id"] if matched_job else None
    
    # 2. Check if already processed in received_emails
    existing = db["received_emails"].find_one({"messageId": msg["messageId"]})
    if existing:
        print(f"Email {msg['messageId']} already exists in database. Skipping.")
        return
        
    # 3. Rule pre-filtering for system noise, auto-replies, and bounces
    is_noise = is_prefiltered_system_noise(msg)
    if is_noise:
        print(f"Skipping system noise / transactional email: '{msg['subject']}' from {msg['fromAddress']}")
        primary_uid = get_primary_user_id(db)
        received_entry = {
            "userId": primary_uid,
            "messageId": msg["messageId"],
            "threadId": msg.get("threadId"),
            "fromAddress": msg["fromAddress"],
            "fromName": msg["fromName"],
            "subject": msg["subject"],
            "dateReceived": msg["dateReceived"],
            "bodySnippet": msg["bodySnippet"],
            "matchedJobId": None,
            "matched_job_id": None,
            "is_system_noise": True,
            "classification": {
                "is_job_offer": False,
                "intent": "SYSTEM_NOTIFICATION",
                "confidence_score": 1.0,
                "summary": "Automated system receipt, account security, or platform alert."
            },
            "created_at": datetime.utcnow()
        }
        db["received_emails"].insert_one(received_entry)
        if "gmail_id" in msg:
            apply_gmail_label(msg["gmail_id"])
        return

    is_bounce = is_prefiltered_bounce(msg)
    is_auto = is_prefiltered_autoreply(msg)
    
    if is_bounce:
        from hr_finder.delivery.bounce import parse_bounce
        from hr_finder.delivery.feedback import record_bounce

        bounce_raw = f"{msg.get('subject', '')}\n{msg.get('bodySnippet', '')}"
        fallback_rcpt = None
        if matched_job and matched_job.get("sent_emails"):
            fallback_rcpt = matched_job["sent_emails"][0] if matched_job["sent_emails"] else None

        bounce_info = parse_bounce(bounce_raw, fallback_recipient=fallback_rcpt)
        ref_url = matched_job.get("ReferenceURL") if matched_job else None
        job_uid = matched_job.get("userId") if matched_job else None
        record_bounce(db, bounce_info, user_id=job_uid, job_ref=ref_url, source="email_watcher")

        diag_summary = bounce_info.get("diagnostic") or bounce_info.get("smtpCode") or "Delivery failure"
        cat_desc = {
            "undeliverable": "Mailbox does not exist (5.1.1)",
            "policy_blocked": "Recipient organization blocks external mail (5.7.1 policy)",
            "sender_blocked": "Sender reputation / anti-spam block (5.7.x)",
            "temporarily_unavailable": "Temporary mail server deferral / greylisted",
        }.get(bounce_info.get("category"), "Email Delivery Failed")

        classification = {
            "is_job_offer": False,
            "intent": "BOUNCE",
            "confidence_score": 0.99,
            "company_name": matched_job.get("Company") if matched_job else msg["fromName"],
            "role_title": matched_job.get("Title") if matched_job else None,
            "salary_mentioned": None,
            "deadline_to_respond": None,
            "summary": f"{cat_desc}: {diag_summary[:180]}",
            "delivery": bounce_info,
        }
    elif is_auto:
        classification = {
            "is_job_offer": False,
            "intent": "AUTO_REPLY",
            "confidence_score": 0.99,
            "company_name": matched_job.get("Company") if matched_job else msg["fromName"],
            "role_title": matched_job.get("Title") if matched_job else None,
            "salary_mentioned": None,
            "deadline_to_respond": None,
            "summary": "System automated auto-reply or out-of-office message."
        }
    else:
        # 4. LLM evaluation
        classification = evaluate_email_with_llm(msg, matched_job)
        
    # Apply processing label on Gmail side if Gmail API
    if "gmail_id" in msg:
        apply_gmail_label(msg["gmail_id"])
        
    intent = classification.get("intent", "OTHER_UPDATE")
    is_offer = classification.get("is_job_offer", False)
    
    # Discard generic newsletters and non-actionable notifications if not linked to any active job hunt record
    if not matched_job_id and intent in ["OTHER_UPDATE", "AUTO_REPLY"]:
        print(f"Skipping generic / unmatched email: '{msg['subject']}' from {msg['fromAddress']} (Intent: {intent})")
        return
        
    company_name = classification.get("company_name") or (matched_job.get("Company") if matched_job else msg["fromName"])
    role_title = classification.get("role_title") or (matched_job.get("Title") if matched_job else "Unknown Role")
    
    # Map intent to status
    new_status = None
    color = "slate"
    
    if intent == "OFFER" or is_offer:
        new_status = "Offer Received"
        color = "emerald"
    elif intent == "INTERVIEW_INVITE":
        new_status = "Interview Scheduled"
        color = "amber"
    elif intent == "REJECTION":
        new_status = "Rejected"
        color = "rose"
    elif intent == "BOUNCE":
        new_status = "Delivery Failed"
        color = "rose"
        
    # 5. Save to received_emails collection
    primary_uid = (matched_job.get("userId") if matched_job else None) or get_primary_user_id(db)
    received_entry = {
        "userId": primary_uid,
        "messageId": msg["messageId"],
        "threadId": msg.get("threadId"),
        "fromAddress": msg["fromAddress"],
        "fromName": msg["fromName"],
        "subject": msg["subject"],
        "dateReceived": msg["dateReceived"],
        "bodySnippet": msg["bodySnippet"],
        "matchedJobId": matched_job_id,
        "matched_job_id": matched_job_id,
        "is_system_noise": False,
        "classification": classification,
        "created_at": datetime.utcnow()
    }
    db["received_emails"].insert_one(received_entry)
    
    # 6. Update associated Job Status in DB
    if matched_job_id and new_status:
        db["jobs"].update_one(
            {"_id": matched_job_id},
            {"$set": {"Status": new_status, "updated_at": datetime.utcnow()}}
        )
        print(f"Updated job status for '{role_title}' at {company_name} to '{new_status}'")
        
        # Also update frontend_jobs.json for UI synchronization fallback
        jobs_json_path = os.path.join(os.path.dirname(__file__), "frontend_jobs.json")
        if os.path.exists(jobs_json_path):
            try:
                with open(jobs_json_path, "r", encoding="utf-8") as f:
                    jobs_list = json.load(f)
                updated = False
                for j in jobs_list:
                    # Match by ReferenceURL or exact title/company
                    ref = matched_job.get("ReferenceURL")
                    if (ref and (j.get("ReferenceURL") == ref or j.get("url") == ref)) or \
                       (j.get("Title") == matched_job.get("Title") and j.get("Company") == matched_job.get("Company")):
                        j["Status"] = new_status
                        updated = True
                if updated:
                    with open(jobs_json_path, "w", encoding="utf-8") as f:
                        json.dump(jobs_list, f, indent=2)
            except Exception as e:
                print(f"Failed to sync status in frontend_jobs.json: {e}")
                
    # 7. Log Activity in activity_logs
    activity_title = f"Email received from {msg['fromName']}"
    if new_status:
        activity_title = f"{new_status}: {company_name}"
        
    # Every activity belongs to a user: the matched job's owner, else the primary user
    activity_user_id = (matched_job or {}).get("userId") or get_primary_user_id(db)
    db["activity_logs"].insert_one({
        "userId": activity_user_id,
        "type": "EMAIL_RECEIVED",
        "title": activity_title,
        "description": f"Subject: {msg['subject']}. Summary: {classification.get('summary')}",
        "metadata": {
            "messageId": msg["messageId"],
            "senderEmail": msg["fromAddress"],
            "company": company_name,
            "jobTitle": role_title,
            "intent": intent,
            "isOffer": is_offer,
            "salary": classification.get("salary_mentioned"),
            "deadline": classification.get("deadline_to_respond")
        },
        "color": color,
        "timestamp": datetime.utcnow(),
        "date_str": datetime.utcnow().strftime("%Y-%m-%d")
    })
    
    # 8. Send Telegram notification
    tg_text = f"📬 <b>Email Update Received</b>\n\n" \
              f"<b>Sender:</b> {msg['fromName']} ({msg['fromAddress']})\n" \
              f"<b>Subject:</b> {msg['subject']}\n" \
              f"<b>Matched Company:</b> {company_name}\n"
              
    if new_status:
        tg_text += f"⚠️ <b>Status Shift:</b> <code>{new_status}</code>\n"
        
    if is_offer:
        salary = classification.get('salary_mentioned') or 'Not specified'
        deadline = classification.get('deadline_to_respond') or 'Not specified'
        tg_text = f"🎉 <b>CONGRATULATIONS! JOB OFFER RECEIVED</b> 🎉\n\n" \
                  f"🏢 <b>Company:</b> {company_name}\n" \
                  f"💼 <b>Role:</b> {role_title}\n" \
                  f"💰 <b>Salary:</b> {salary}\n" \
                  f"⏳ <b>Respond By:</b> {deadline}\n\n" \
                  f"<i>Summary: {classification.get('summary')}</i>"
    elif intent == "INTERVIEW_INVITE":
        tg_text = f"📅 <b>INTERVIEW INVITATION</b> 📅\n\n" \
                  f"🏢 <b>Company:</b> {company_name}\n" \
                  f"💼 <b>Role:</b> {role_title}\n" \
                  f"💬 <i>Summary: {classification.get('summary')}</i>"
    elif intent == "REJECTION":
        tg_text = f"💔 <b>Application Update (Rejection)</b>\n\n" \
                  f"🏢 <b>Company:</b> {company_name}\n" \
                  f"💼 <b>Role:</b> {role_title}\n" \
                  f"💬 <i>Summary: {classification.get('summary')}</i>"
    elif intent == "BOUNCE":
        tg_text = f"⚠️ <b>EMAIL DELIVERY FAILED</b> ⚠️\n\n" \
                  f"🏢 <b>Company:</b> {company_name}\n" \
                  f"💼 <b>Role:</b> {role_title}\n" \
                  f"💬 <i>Summary: {classification.get('summary')}</i>\n\n" \
                  f"Please verify the recipient's email address and re-apply!"
                  
    send_telegram_alert(tg_text)

# Main Executable Poller
def poll_and_watch():
    config = load_email_config()
    auth_mode = config.get("authMode", "imap")
    
    messages = []
    if auth_mode == "imap":
        messages = fetch_emails_via_imap()
    elif auth_mode == "oauth2":
        messages = fetch_emails_via_gmail_api()
        
    if not messages:
        print("No new emails found or configuration inactive.")
        return
        
    print(f"Polling discovered {len(messages)} new message(s) to process.")
    for msg in messages:
        try:
            process_message(msg)
        except Exception as e:
            print(f"Error processing message {msg.get('messageId')}: {e}")

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="AI-Job-Hunt Email Inbox Watcher service")
    parser.add_argument("--poll", action="store_true", help="Run polling watch loop once")
    parser.add_argument("--telegram-test", type=str, help="Send a test message via Telegram bot")
    
    args = parser.parse_args()
    
    if args.telegram_test:
        print("Sending test Telegram message...")
        success = send_telegram_alert(args.telegram_test)
        if not success:
            sys.exit(1)
    elif args.poll:
        poll_and_watch()
    else:
        print("Starting continuous polling loop (every 10 minutes)...")
        import time
        while True:
            try:
                poll_and_watch()
            except KeyboardInterrupt:
                print("Watcher stopped.")
                break
            except Exception as e:
                print(f"Error in watcher loop: {e}")
            time.sleep(600) # Poll every 10 minutes
