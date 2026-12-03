# Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
# See LICENSE and NOTICE in the repository root for attribution and usage terms.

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
import email_tracker
from hr_finder.delivery.bounce import extract_recipient_from_text, parse_bounce
from hr_finder.delivery.feedback import record_bounce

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

def _extract_body_from_imap_msg(msg):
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
    if "<html" in body.lower() or "<div" in body.lower():
        body_clean = re.sub(r'<style.*?>.*?</style>', '', body, flags=re.DOTALL | re.IGNORECASE)
        body_clean = re.sub(r'<script.*?>.*?</script>', '', body_clean, flags=re.DOTALL | re.IGNORECASE)
        body_clean = re.sub(r'<[^>]+>', ' ', body_clean)
        return ' '.join(body_clean.split())
    return body


def _extract_body_from_gmail_payload(payload):
    import base64
    body = ""
    parts = [payload]
    while parts:
        part = parts.pop()
        if part.get("parts"):
            parts.extend(part.get("parts"))
        mime_type = part.get("mimeType", "")
        body_data = part.get("body", {}).get("data", "")
        if mime_type == "text/plain" and body_data:
            try:
                body = base64.urlsafe_b64decode(body_data.encode()).decode("utf-8", errors="ignore")
                break
            except Exception:
                pass
        elif mime_type == "text/html" and body_data and not body:
            try:
                body = base64.urlsafe_b64decode(body_data.encode()).decode("utf-8", errors="ignore")
            except Exception:
                pass
    if "<html" in body.lower() or "<div" in body.lower():
        body_clean = re.sub(r'<style.*?>.*?</style>', '', body, flags=re.DOTALL | re.IGNORECASE)
        body_clean = re.sub(r'<script.*?>.*?</script>', '', body_clean, flags=re.DOTALL | re.IGNORECASE)
        body_clean = re.sub(r'<[^>]+>', ' ', body_clean)
        return ' '.join(body_clean.split())
    return body


def _decode_hdr(val):
    if not val:
        return ""
    out = ""
    for part, encoding in decode_header(val):
        if isinstance(part, bytes):
            out += part.decode(encoding or "utf-8", errors="ignore")
        else:
            out += part
    return out


def _parse_date_hdr(date_str):
    if date_str:
        try:
            dt = email.utils.parsedate_to_datetime(date_str)
            return dt.replace(tzinfo=None)
        except Exception:
            pass
    return datetime.utcnow()


def _parse_gmail_message_node(msg_details, ledger=None):
    payload = msg_details.get("payload", {})
    headers = payload.get("headers", [])
    hdr_map = {}
    for h in headers:
        hdr_map[h["name"].lower()] = h["value"]

    subject = hdr_map.get("subject", "")
    from_header = hdr_map.get("from", "")
    to_header = hdr_map.get("to", "")
    message_id_header = hdr_map.get("message-id") or msg_details.get("id", "")
    in_reply_to = hdr_map.get("in-reply-to", "")
    references = hdr_map.get("references", "")
    date_str = hdr_map.get("date", "")
    failed_hdr = hdr_map.get("x-failed-recipients", "")

    from_name, from_email = parseaddr(from_header)
    to_addrs = [addr.lower() for _, addr in email.utils.getaddresses([to_header]) if addr]
    failed_rcpts = [addr.lower() for _, addr in email.utils.getaddresses([failed_hdr]) if addr]
    body_clean = _extract_body_from_gmail_payload(payload)

    embedded_ids = []
    if email_tracker.is_bounce_like(from_email, subject, hdr_map.get("content-type", "")):
        embedded_ids = email_tracker.extract_message_ids(body_clean)
        rcpt_from_body = extract_recipient_from_text(body_clean)
        if rcpt_from_body and rcpt_from_body not in failed_rcpts:
            failed_rcpts.append(rcpt_from_body)

    senders = (ledger or {}).get("sender_emails") or set()
    direction = "out" if (from_email or "").lower() in senders else "in"

    return {
        "messageId": email_tracker.normalize_message_id(message_id_header) or msg_details.get("id", ""),
        "gmail_id": msg_details.get("id", ""),
        "threadId": msg_details.get("threadId", ""),
        "inReplyTo": email_tracker.normalize_message_id(in_reply_to),
        "references": references,
        "embeddedIds": embedded_ids,
        "failedRecipient": failed_rcpts[0] if failed_rcpts else "",
        "failedRecipients": failed_rcpts,
        "fromAddress": (from_email or "").lower(),
        "fromName": from_name,
        "to": to_addrs,
        "subject": subject,
        "dateReceived": _parse_date_hdr(date_str),
        "bodyText": body_clean[:20000],
        "bodySnippet": body_clean[:2500],
        "direction": direction,
    }


# IMAP Connection Fetcher (Privacy-Scoped to App-Sent Message-IDs & Recipients)
def fetch_emails_via_imap(lookback_days=None):
    config = load_email_config()
    if not config or config.get("authMode", "imap") != "imap":
        print("IMAP mode not active or configuration missing.")
        return []

    email_address = config.get("email")
    password = config.get("password")
    imap_host = config.get("host") or "imap.gmail.com"
    if "gmail.com" in imap_host:
        imap_host = "imap.gmail.com"
    elif "outlook.com" in imap_host or "office365" in imap_host:
        imap_host = "outlook.office365.com"

    if not email_address or not password:
        print("IMAP email or app password not configured.")
        return []

    db = get_db()
    if db is None:
        return []

    days = lookback_days or email_tracker.watcher_lookback_days()
    ledger = email_tracker.build_app_sent_ledger(db, lookback_days=days)
    if not ledger["message_ids"] and not ledger["recipient_emails"]:
        print("No app-sent emails in ledger; skipping IMAP inbox read for privacy.")
        return []

    print(f"Privacy-scoped IMAP check for {email_address} ({len(ledger['message_ids'])} message-IDs, {len(ledger['recipient_emails'])} recipients)...")
    fetched_messages = []

    try:
        mail = imaplib.IMAP4_SSL(imap_host, 993)
        mail.login(email_address, password)
        mail.select("inbox", readonly=True)

        date_since = (datetime.now() - timedelta(days=days)).strftime("%d-%b-%Y")
        status, messages = mail.search(None, f'(SINCE "{date_since}")')
        if status != "OK":
            print("Failed to search IMAP inbox.")
            return []

        message_ids = messages[0].split()
        print(f"Scanning headers of {len(message_ids)} recent IMAP emails against app-sent ledger...")

        header_query = "(BODY.PEEK[HEADER.FIELDS (MESSAGE-ID IN-REPLY-TO REFERENCES FROM TO SUBJECT X-FAILED-RECIPIENTS DATE CONTENT-TYPE)])"
        for msg_id in reversed(message_ids):
            st_hdr, hdr_data = mail.fetch(msg_id, header_query)
            if st_hdr != "OK" or not hdr_data or not isinstance(hdr_data[0], tuple):
                continue

            hdr_msg = email.message_from_bytes(hdr_data[0][1])
            from_name, from_email = parseaddr(hdr_msg.get("From", ""))
            from_clean = (from_email or "").lower()
            subject = _decode_hdr(hdr_msg.get("Subject", ""))
            in_reply_to = hdr_msg.get("In-Reply-To", "")
            references = hdr_msg.get("References", "")
            to_addrs = [a.lower() for _, a in email.utils.getaddresses([hdr_msg.get("To", "")]) if a]
            failed_hdr = hdr_msg.get("X-Failed-Recipients", "")
            failed_rcpts = [a.lower() for _, a in email.utils.getaddresses([failed_hdr]) if a]
            ctype = hdr_msg.get("Content-Type", "")

            matched, reason = email_tracker.message_matches_ledger(
                ledger,
                from_addr=from_clean,
                to_addrs=to_addrs,
                in_reply_to=in_reply_to,
                references=references,
                failed_recipients=failed_rcpts,
                subject=subject,
                content_type=ctype,
            )
            bounce_candidate = email_tracker.is_bounce_like(from_clean, subject, ctype)
            if not matched and not bounce_candidate:
                continue  # Privacy gate: never fetch body of non-app email

            message_id_header = email_tracker.normalize_message_id(hdr_msg.get("Message-ID", "")) or f"imap_{msg_id.decode()}"
            if db["received_emails"].find_one({"messageId": message_id_header}):
                continue

            st_full, msg_data = mail.fetch(msg_id, "(BODY.PEEK[])")
            if st_full != "OK" or not msg_data or not isinstance(msg_data[0], tuple):
                continue

            raw_email = msg_data[0][1]
            full_msg = email.message_from_bytes(raw_email)
            body_clean = _extract_body_from_imap_msg(full_msg)

            embedded_ids = []
            if bounce_candidate:
                raw_text = raw_email.decode("utf-8", errors="replace")
                embedded_ids = email_tracker.extract_message_ids(raw_text)
                rcpt_body = extract_recipient_from_text(raw_text)
                if rcpt_body and rcpt_body not in failed_rcpts:
                    failed_rcpts.append(rcpt_body)
                matched, reason = email_tracker.message_matches_ledger(
                    ledger,
                    from_addr=from_clean,
                    to_addrs=to_addrs,
                    in_reply_to=in_reply_to,
                    references=references,
                    embedded_ids=embedded_ids,
                    failed_recipients=failed_rcpts,
                    subject=subject,
                    content_type=ctype,
                )
                if not matched:
                    continue  # Unrelated bounce not sent by this app

            fetched_messages.append({
                "messageId": message_id_header,
                "threadId": full_msg.get("Thread-ID", message_id_header),
                "inReplyTo": email_tracker.normalize_message_id(in_reply_to),
                "references": references,
                "embeddedIds": embedded_ids,
                "failedRecipient": failed_rcpts[0] if failed_rcpts else "",
                "failedRecipients": failed_rcpts,
                "fromAddress": from_clean,
                "fromName": _decode_hdr(from_name),
                "to": to_addrs,
                "subject": subject,
                "dateReceived": _parse_date_hdr(hdr_msg.get("Date", "")),
                "bodyText": body_clean[:20000],
                "bodySnippet": body_clean[:2500],
                "matchReason": reason,
            })

        mail.close()
        mail.logout()
    except Exception as e:
        print(f"IMAP polling error: {e}")

    return fetched_messages


# Gmail API Fetcher (Privacy-Scoped + Full Thread Hydration)
def fetch_emails_via_gmail_api(lookback_days=None):
    config = load_email_config()
    if not config or config.get("authMode", "imap") != "oauth2":
        return []

    service = get_gmail_service_from_tokens(config)
    if not service:
        print("Gmail OAuth service not authorized.")
        return []

    db = get_db()
    if db is None:
        return []

    days = lookback_days or email_tracker.watcher_lookback_days()
    ledger = email_tracker.build_app_sent_ledger(db, lookback_days=days)
    if not ledger["message_ids"] and not ledger["recipient_emails"] and not ledger["gmail_thread_ids"]:
        print("No app-sent emails in ledger; skipping Gmail API inbox read for privacy.")
        return []

    print(f"Privacy-scoped Gmail API check ({len(ledger['message_ids'])} message-IDs, {len(ledger['recipient_emails'])} recipients)...")
    fetched_messages = []
    hydrated_threads: dict[str, list[dict]] = {}

    try:
        query = f"newer_than:{days}d"
        results = service.users().messages().list(userId="me", q=query, maxResults=200).execute()
        messages = results.get("messages", [])
        print(f"Inspecting metadata of {len(messages)} Gmail message(s) against app-sent ledger...")

        meta_headers = ["Message-ID", "In-Reply-To", "References", "From", "To", "Subject", "X-Failed-Recipients", "Date", "Content-Type"]
        for m in messages:
            msg_id = m["id"]
            thread_id = m["threadId"]

            if db["received_emails"].find_one({"$or": [{"gmail_id": msg_id}, {"messageId": msg_id}]}):
                continue

            # Step 1: Metadata-only fetch (privacy protection: no personal bodies read)
            meta = service.users().messages().get(
                userId="me", id=msg_id, format="metadata", metadataHeaders=meta_headers
            ).execute()
            hdr_map = {h["name"].lower(): h["value"] for h in (meta.get("payload", {}).get("headers") or [])}
            from_name, from_email = parseaddr(hdr_map.get("from", ""))
            from_clean = (from_email or "").lower()
            subject = hdr_map.get("subject", "")
            in_reply_to = hdr_map.get("in-reply-to", "")
            references = hdr_map.get("references", "")
            to_addrs = [a.lower() for _, a in email.utils.getaddresses([hdr_map.get("to", "")]) if a]
            failed_rcpts = [a.lower() for _, a in email.utils.getaddresses([hdr_map.get("x-failed-recipients", "")]) if a]
            ctype = hdr_map.get("content-type", "")

            matched, reason = email_tracker.message_matches_ledger(
                ledger,
                from_addr=from_clean,
                to_addrs=to_addrs,
                in_reply_to=in_reply_to,
                references=references,
                gmail_thread_id=thread_id,
                failed_recipients=failed_rcpts,
                subject=subject,
                content_type=ctype,
            )
            bounce_candidate = email_tracker.is_bounce_like(from_clean, subject, ctype)
            if not matched and not bounce_candidate:
                continue  # Privacy gate: skip personal / unrelated email

            # Step 2: Hydrate the matched Gmail thread in full
            if thread_id not in hydrated_threads:
                th = service.users().threads().get(userId="me", id=thread_id, format="full").execute()
                hydrated_threads[thread_id] = [_parse_gmail_message_node(tm, ledger) for tm in th.get("messages", [])]

            thread_msgs = hydrated_threads[thread_id]
            current_node = next((tm for tm in thread_msgs if tm["gmail_id"] == msg_id), None)
            if not current_node:
                full_detail = service.users().messages().get(userId="me", id=msg_id, format="full").execute()
                current_node = _parse_gmail_message_node(full_detail, ledger)

            if bounce_candidate and not matched:
                # Double-check DSN body against app ledger before accepting
                embedded_ids = list(current_node.get("embeddedIds") or [])
                for tm in thread_msgs:
                    embedded_ids.extend(email_tracker.extract_message_ids(tm.get("messageId")))
                    embedded_ids.extend(email_tracker.extract_message_ids(tm.get("inReplyTo")))
                matched, reason = email_tracker.message_matches_ledger(
                    ledger,
                    from_addr=from_clean,
                    to_addrs=to_addrs,
                    in_reply_to=in_reply_to,
                    references=references,
                    embedded_ids=embedded_ids,
                    gmail_thread_id=thread_id,
                    failed_recipients=current_node.get("failedRecipients") or failed_rcpts,
                    subject=subject,
                    content_type=ctype,
                )
                if not matched:
                    continue

            # Skip pure self-sent outbound echoes unless there is an inbound message in thread
            if (from_clean in ledger["sender_emails"]) and not bounce_candidate:
                continue

            current_node["matchReason"] = reason
            current_node["threadMessages"] = thread_msgs
            fetched_messages.append(current_node)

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
    
    try:
        import groq_client
        raw = groq_client.call_ai_chat(
            [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            format_json=True,
            temperature=0.0,
            timeout=25,
            max_tokens=500,
        )
        parsed = groq_client.safe_parse_json(raw)
        if isinstance(parsed, dict) and parsed.get("intent"):
            return parsed
    except Exception as e:
        print(f"AI classification exception: {e}")
        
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

# Process Fetched Message (Only app-matched threads reach here)
def process_message(msg):
    db = get_db()
    if db is None:
        return

    email_tracker.ensure_thread_indexes(db)
    print(f"\nProcessing matched email from {msg['fromAddress']}: '{msg['subject']}'")

    # 1. Match to job application
    matched_job = match_email_to_job(msg)
    matched_job_id = matched_job["_id"] if matched_job else None
    primary_uid = (matched_job.get("userId") if matched_job else None) or get_primary_user_id(db)

    # 2. Check if already processed in received_emails
    existing = db["received_emails"].find_one({"messageId": msg["messageId"]})
    if existing:
        print(f"Email {msg['messageId']} already exists in database. Skipping.")
        return

    # 3. Rule pre-filtering for bounces / auto-replies
    is_bounce = is_prefiltered_bounce(msg)
    is_auto = is_prefiltered_autoreply(msg)
    bounce_info = None

    if is_bounce:
        bounce_raw = f"{msg.get('subject', '')}\n{msg.get('bodyText') or msg.get('bodySnippet', '')}"
        fallback_rcpt = msg.get("failedRecipient") or None
        if not fallback_rcpt and matched_job and matched_job.get("sent_emails"):
            fallback_rcpt = matched_job["sent_emails"][0] if matched_job["sent_emails"] else None

        bounce_info = parse_bounce(bounce_raw, fallback_recipient=fallback_rcpt)
        ref_url = matched_job.get("ReferenceURL") if matched_job else None
        job_uid = matched_job.get("userId") if matched_job else primary_uid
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
        classification = evaluate_email_with_llm(msg, matched_job)

    # 4. Hydrate & score full thread in email_threads
    thread_doc = email_tracker.find_or_backfill_thread(db, primary_uid, msg.get("matchReason", ""), msg)
    thread_id_str = None
    ai_thread_analysis = None

    if thread_doc:
        existing_mids = {email_tracker.normalize_message_id(m.get("messageId")) for m in (thread_doc.get("messages") or [])}
        new_msgs = []
        source_nodes = msg.get("threadMessages") or [msg]
        for node in source_nodes:
            n_mid = email_tracker.normalize_message_id(node.get("messageId"))
            if n_mid and n_mid in existing_mids:
                continue
            existing_mids.add(n_mid)
            new_msgs.append({
                "direction": node.get("direction") or "in",
                "kind": "bounce" if is_bounce else ("auto_reply" if is_auto else ("reply" if node.get("direction") == "in" else "initial")),
                "messageId": n_mid,
                "inReplyTo": email_tracker.normalize_message_id(node.get("inReplyTo")),
                "from": (node.get("fromAddress") or "").lower(),
                "to": node.get("to") or [],
                "subject": node.get("subject") or "",
                "bodyText": (node.get("bodyText") or node.get("bodySnippet") or "")[:20000],
                "snippet": (node.get("bodySnippet") or "")[:300],
                "at": node.get("dateReceived") or datetime.utcnow(),
                "gmailId": node.get("gmail_id"),
            })

        if new_msgs:
            thread_doc["messages"] = list(thread_doc.get("messages") or []) + new_msgs
        if is_bounce and bounce_info:
            thread_doc["status"] = "bounced"
            thread_doc["delivery"] = {
                "status": "bounced",
                "category": bounce_info.get("category"),
                "smtpCode": bounce_info.get("smtpCode"),
                "diagnostic": bounce_info.get("diagnostic"),
                "provider": bounce_info.get("provider"),
                "lastAttemptAt": datetime.utcnow(),
            }
        else:
            thread_doc["delivery"] = {
                **(thread_doc.get("delivery") or {}),
                "status": "ok",
            }

        ai_thread_analysis = email_tracker.analyze_and_score_thread(thread_doc)
        new_thread_status = "bounced" if is_bounce else email_tracker.outcome_to_thread_status(ai_thread_analysis["outcome"])
        all_new_mids = [m["messageId"] for m in new_msgs if m.get("messageId")]

        update_set = {
            "status": new_thread_status,
            "delivery": thread_doc["delivery"],
            "aiAnalysis": ai_thread_analysis,
            "lastInboundAt": msg.get("dateReceived") or datetime.utcnow(),
            "lastCheckedAt": datetime.utcnow(),
            "updatedAt": datetime.utcnow(),
        }
        if msg.get("threadId") and "@" not in str(msg.get("threadId")):
            update_set["gmailThreadId"] = str(msg["threadId"])
        if matched_job_id and not thread_doc.get("jobId"):
            update_set["jobId"] = matched_job_id
            update_set["jobRef"] = matched_job.get("ReferenceURL") or ""

        upd_ops = {"$set": update_set}
        if new_msgs:
            upd_ops["$push"] = {"messages": {"$each": new_msgs}}
        if all_new_mids:
            upd_ops["$addToSet"] = {"messageIds": {"$each": all_new_mids}}
        db[email_tracker.COLLECTION].update_one({"_id": thread_doc["_id"]}, upd_ops)
        thread_id_str = str(thread_doc["_id"])

    # Apply processing label on Gmail side if Gmail API
    if msg.get("gmail_id"):
        apply_gmail_label(msg["gmail_id"])

    intent = classification.get("intent", "OTHER_UPDATE")
    is_offer = classification.get("is_job_offer", False)
    company_name = classification.get("company_name") or (matched_job.get("Company") if matched_job else (thread_doc or {}).get("company") or msg["fromName"])
    role_title = classification.get("role_title") or (matched_job.get("Title") if matched_job else (thread_doc or {}).get("jobTitle") or "Unknown Role")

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

    # 5. Save to received_emails collection (only matched app emails!)
    received_entry = {
        "userId": primary_uid,
        "messageId": msg["messageId"],
        "gmail_id": msg.get("gmail_id"),
        "threadId": msg.get("threadId"),
        "emailThreadId": thread_id_str,
        "fromAddress": msg["fromAddress"],
        "fromName": msg["fromName"],
        "subject": msg["subject"],
        "dateReceived": msg["dateReceived"],
        "bodySnippet": msg["bodySnippet"],
        "matchedJobId": matched_job_id,
        "matched_job_id": matched_job_id,
        "company": company_name,
        "is_system_noise": False,
        "classification": classification,
        "aiAnalysis": ai_thread_analysis,
        "created_at": datetime.utcnow()
    }
    db["received_emails"].insert_one(received_entry)

    # 6. Update associated Job Status in DB
    if matched_job_id and new_status:
        job_set = {"Status": new_status, "updated_at": datetime.utcnow()}
        if ai_thread_analysis:
            job_set["outreachScore"] = ai_thread_analysis.get("score")
            job_set["outreachOutcome"] = ai_thread_analysis.get("outcome")
        db["jobs"].update_one({"_id": matched_job_id}, {"$set": job_set})
        print(f"Updated job status for '{role_title}' at {company_name} to '{new_status}'")

        jobs_json_path = os.path.join(os.path.dirname(__file__), "frontend_jobs.json")
        if os.path.exists(jobs_json_path):
            try:
                with open(jobs_json_path, "r", encoding="utf-8") as f:
                    jobs_list = json.load(f)
                updated = False
                for j in jobs_list:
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
    activity_title = f"Email received from {msg['fromName'] or msg['fromAddress']}"
    if new_status:
        activity_title = f"{new_status}: {company_name}"

    activity_user_id = (matched_job or {}).get("userId") or (thread_doc or {}).get("userId") or primary_uid
    db["activity_logs"].insert_one({
        "userId": activity_user_id,
        "type": "EMAIL_RECEIVED",
        "title": activity_title,
        "description": f"Subject: {msg['subject']}. Summary: {(ai_thread_analysis or {}).get('summary') or classification.get('summary')}",
        "metadata": {
            "messageId": msg["messageId"],
            "threadId": thread_id_str,
            "jobId": str(matched_job_id) if matched_job_id else ((str(thread_doc["jobId"])) if (thread_doc and thread_doc.get("jobId")) else None),
            "jobRef": (matched_job or {}).get("ReferenceURL") or (thread_doc or {}).get("jobRef"),
            "senderEmail": msg["fromAddress"],
            "company": company_name,
            "jobTitle": role_title,
            "intent": intent,
            "outcome": (ai_thread_analysis or {}).get("outcome"),
            "aiScore": (ai_thread_analysis or {}).get("score"),
            "deliveryCategory": (bounce_info or {}).get("category"),
            "smtpCode": (bounce_info or {}).get("smtpCode"),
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
def poll_and_watch(lookback_days=None):
    config = load_email_config()
    auth_mode = config.get("authMode", "imap")

    messages = []
    if auth_mode == "imap":
        messages = fetch_emails_via_imap(lookback_days=lookback_days)
    elif auth_mode == "oauth2":
        messages = fetch_emails_via_gmail_api(lookback_days=lookback_days)

    processed_count = 0
    if not messages:
        print("No new matched app-sent emails found.")
    else:
        print(f"Polling discovered {len(messages)} matched message(s) to process.")
        for msg in messages:
            try:
                process_message(msg)
                processed_count += 1
            except Exception as e:
                print(f"Error processing message {msg.get('messageId')}: {e}")

    # Sweep silent failures (emails without reply/bounce after EMAIL_SILENT_FAILURE_DAYS)
    db = get_db()
    silent_marked = email_tracker.sweep_silent_failures(db) if db is not None else 0
    return {"processed": processed_count, "silentFailedMarked": silent_marked}


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="AI-Job-Hunt Email Inbox Watcher service")
    parser.add_argument("--poll", action="store_true", help="Run polling watch loop once")
    parser.add_argument("--lookback-days", type=int, default=None, help="Override lookback window in days")
    parser.add_argument("--json", action="store_true", help="Print JSON summary on stdout")
    parser.add_argument("--telegram-test", type=str, help="Send a test message via Telegram bot")

    args = parser.parse_args()

    if args.telegram_test:
        print("Sending test Telegram message...")
        success = send_telegram_alert(args.telegram_test)
        if not success:
            sys.exit(1)
    elif args.poll:
        stats = poll_and_watch(lookback_days=args.lookback_days)
        if args.json:
            print(json.dumps({"success": True, **stats}))
    else:
        print("Starting continuous polling loop (every 10 minutes)...")
        import time
        while True:
            try:
                poll_and_watch(lookback_days=args.lookback_days)
            except KeyboardInterrupt:
                print("Watcher stopped.")
                break
            except Exception as e:
                print(f"Error in watcher loop: {e}")
            time.sleep(600)
