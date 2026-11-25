"""Outreach drafts and the only code path that sends automation email (send_queue_item)."""
import json
import logging
import os
import smtplib
from datetime import datetime, timedelta
from email.message import EmailMessage

from .db import ROOT_DIR, get_db, is_dry_run
from . import queue as q
from . import settings as st

log = logging.getLogger("automation")

RECENT_DRAFTS = 10
AI_SOURCES = st.AI_SOURCES

DEFAULT_SUBJECT = "Application for {title} - {senderName}"
DEFAULT_BODY = ("Dear {company} Hiring Team,\n\nI am writing to express my strong interest in the {title} role at "
                "{company}. My experience aligns closely with the requirements of this role.\n\nBest regards,\n{senderName}")


# --- user / config ----------------------------------------------------------------------------------

def get_user(user_id, db=None):
    db = db if db is not None else get_db()
    return db["users"].find_one({"_id": st.to_oid(user_id)}) if db is not None else None


def is_primary_user(user_id, db=None):
    db = db if db is not None else get_db()
    try:
        import mongo_client
        return st.to_oid(user_id) == mongo_client.get_primary_user_id(db)
    except Exception:
        return False


def _file_email_config():
    path = os.path.join(ROOT_DIR, "email_config.json")
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def load_user_email_config(user_doc, primary=False):
    """users.emailConfig (what the dashboard's /api/email-config stores). email_config.json is only a
    fallback for the primary user, because that shared file holds one person's settings."""
    cfg = (user_doc or {}).get("emailConfig") or {}
    if cfg:
        return cfg
    return _file_email_config() if primary else {}


def telegram_config(user_id, db=None):
    """Returns (botToken, chatId) or (None, None)."""
    db = db if db is not None else get_db()
    user = get_user(user_id, db)
    primary = is_primary_user(user_id, db)
    tg = (load_user_email_config(user, primary).get("telegram") or {})
    token = tg.get("botToken") or (os.getenv("TELEGRAM_BOT_TOKEN") if primary else None)
    chat_id = tg.get("chatId") or (os.getenv("TELEGRAM_CHAT_ID") if primary else None)
    if not token or not chat_id:
        return None, None
    return str(token), str(chat_id)


# --- drafts -----------------------------------------------------------------------------------------

def fill_template(text, values):
    out = text or ""
    for key, val in values.items():
        out = out.replace("{" + key + "}", str(val or ""))
    return out


def recent_draft_bodies(user_id, db=None, limit=RECENT_DRAFTS):
    """Bodies of the user's last `limit` queue drafts (newest first): the AI writer avoids repeating them."""
    db = db if db is not None else get_db()
    if db is None:
        return []
    docs = db[st.QUEUE].find({"userId": st.to_oid(user_id), "draft.body": {"$exists": True}}).sort("createdAt", -1).limit(limit)
    return [((d.get("draft") or {}).get("body") or "") for d in docs if (d.get("draft") or {}).get("body")]


def ai_write(job, candidate, recruiter=None, research="", samples=None, recent_drafts=None):
    """outreach_writer.write_message("email", ...). A separate function so tests can replace it."""
    import outreach_writer
    return outreach_writer.write_message("email", job, candidate, recruiter=recruiter, research=research,
                                         samples=samples, recent_drafts=recent_drafts)


def build_draft(user_doc, email_cfg, title, company, contact_name=None, llm_draft=None, primary=False,
                ai=None, email_writing="ai"):
    """
    AI first: with `ai` ({description, research, recruiter: {name, title}, recent_drafts}) and email_writing
    "ai", outreach_writer writes the email from the user's own resume profile (source "ai" | "repaired", plus
    archetype). When it falls back or fails: the user's saved template (emailConfig.template, placeholders
    {firstName} {title} {company} {jobRoleSentence}), then the plain default.
    In "template" mode (or without `ai`) the old order holds: saved template, jd_parser's draft (primary user
    only), default.
    """
    sender_name = (user_doc or {}).get("name") or ""
    first = (contact_name or "").split()[0] if (contact_name or "").strip() else "Hiring Team"
    values = {
        "firstName": first,
        "title": title or "the open",
        "company": company or "your company",
        "jobRoleSentence": f", specifically regarding the {title} role" if title else "",
        "senderName": sender_name,
    }
    ai_mode = ai is not None and email_writing != "template"
    if ai_mode:
        try:
            import outreach_writer
            res = ai_write({"title": title or "", "company": company or "", "description": ai.get("description") or ""},
                           outreach_writer.load_candidate(user_doc), recruiter=ai.get("recruiter"),
                           research=ai.get("research") or "", samples=(user_doc or {}).get("writingSamples") or [],
                           recent_drafts=ai.get("recent_drafts") or [])
            if res and res.get("source") in AI_SOURCES and (res.get("subject") or "").strip() and (res.get("body") or "").strip():
                return {"subject": res["subject"].strip(), "body": res["body"].strip(), "source": res["source"],
                        "archetype": res.get("archetype")}
        except Exception as e:  # noqa: BLE001 - the AI step must never stop a run
            log.warning("AI email writing failed, using the template: %s", e)
    tpl = (email_cfg or {}).get("template") or {}
    if (tpl.get("subject") or "").strip() and (tpl.get("body") or "").strip():
        return {"subject": fill_template(tpl["subject"], values), "body": fill_template(tpl["body"], values),
                "source": "template"}
    if not ai_mode and primary and llm_draft and (llm_draft.get("subject") or "").strip() and (llm_draft.get("body") or "").strip():
        return {"subject": llm_draft["subject"].strip(), "body": llm_draft["body"].strip(), "source": "llm"}
    return {"subject": fill_template(DEFAULT_SUBJECT, values).rstrip(" -"),
            "body": fill_template(DEFAULT_BODY, values), "source": "default"}


# --- resume -----------------------------------------------------------------------------------------

def resume_url(user_doc):
    return ((user_doc or {}).get("resume") or {}).get("url") or None


def load_resume_attachment(user_doc, primary=False):
    """(filename, bytes) of the user's uploaded resume (Cloudinary signed download, as scraper_pipeline
    does), else my_resume.pdf in the repo for the primary user; None when there is none."""
    import requests
    resume = (user_doc or {}).get("resume") or {}
    name = resume.get("originalFilename") or f"{((user_doc or {}).get('name') or 'Resume').replace(' ', '_')}_Resume.pdf"
    urls = []
    try:
        from scraper_pipeline import cloudinary_signed_download_url
        urls.append(cloudinary_signed_download_url(resume.get("publicId"), resume.get("format") or "pdf"))
    except Exception:
        pass
    urls.append(resume.get("url"))
    for url in filter(None, urls):
        try:
            resp = requests.get(url, timeout=30)
            if resp.ok and resp.content[:4] == b"%PDF":
                return name, resp.content
        except Exception as e:
            log.debug("resume download failed: %s", e)
    if primary:
        for fname in ("my_resume.pdf", "my-cv.pdf"):
            path = os.path.join(ROOT_DIR, fname)
            if os.path.exists(path):
                with open(path, "rb") as f:
                    return name, f.read()
    return None


# --- sending ----------------------------------------------------------------------------------------

def _smtp_send(cfg, msg):
    port = int(cfg.get("port") or 587)
    smtp_cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
    with smtp_cls(cfg["host"], port, timeout=30) as server:
        if port != 465:
            server.starttls()
        server.login(cfg["email"], cfg["password"])
        server.send_message(msg)


def recipient_recently_emailed(user_id, email, db=None, days=st.DEDUPE_DAYS, exclude_item_id=None):
    db = db if db is not None else get_db()
    cutoff = datetime.utcnow() - timedelta(days=days)
    flt = {"userId": st.to_oid(user_id), "status": "sent", "contactEmail": (email or "").lower(),
           "sentAt": {"$gte": cutoff}}
    if exclude_item_id is not None:
        flt["_id"] = {"$ne": exclude_item_id}
    return bool(db[st.QUEUE].count_documents(flt))


def check_send_allowed(item, db=None, auto=False):
    """(allowed, reason). Daily cap always; for auto-send also: not paused (read now, so a pause during a long
    run counts), a verified address and the company 30-day dedupe; for a send the user approved, only the same
    recipient within 30 days blocks (the card already warned about the company)."""
    db = db if db is not None else get_db()
    user_id = item["userId"]
    s = st.load_settings(user_id, db)
    if auto and s.get("paused"):
        return False, st.PAUSED_REASON
    if auto and not st.email_is_verified(item):
        return False, "Recruiter email is not verified (only verified addresses are auto-sent)"
    sent = st.sent_today_count(user_id, db)
    if sent >= s["dailyEmailCap"]:
        return False, f"Daily email cap reached ({sent}/{s['dailyEmailCap']})"
    if auto and st.company_recently_contacted(user_id, item.get("company"), db, exclude_item_id=item.get("_id")):
        return False, f"Already emailed this company in the last {st.DEDUPE_DAYS} days"
    if recipient_recently_emailed(user_id, item.get("contactEmail"), db, exclude_item_id=item.get("_id")):
        return False, f"Already emailed {item.get('contactEmail')} in the last {st.DEDUPE_DAYS} days"
    if auto and st.is_ai_draft(item):  # review the first AI emails yourself before they go out on their own
        reviewed = st.ai_reviewed_count(user_id, db)
        if reviewed < st.AI_REVIEW_FIRST:
            return False, st.ai_review_reason(reviewed)
    return True, ""


def _record_success(item, auto, db, message_id=""):
    import mongo_client
    user_id = item["userId"]
    email = item["contactEmail"].lower()
    ref = item["jobRef"]
    primary = is_primary_user(user_id, db)
    status_label = "Auto-Applied" if auto else "Outreach Sent"
    mongo_client.update_job_status(ref, status_label, extra_data={"ContactEmail": email, "autoApplied": bool(auto)},
                                   user_id=user_id)
    # frontend_jobs.json is the primary user's shared file; other users only get the MongoDB record
    jobs_file = os.path.join(ROOT_DIR, "frontend_jobs.json") if primary else ""
    mongo_client.record_sent_email(ref, email, jobs_file_path=jobs_file, user_id=user_id)
    now = datetime.utcnow()
    entry = {"to": email, "channel": "email", "subject": item["draft"]["subject"], "body": item["draft"]["body"],
             "messageId": message_id or None, "sentAt": now.isoformat(), "date": now.strftime("%Y-%m-%d"), "via": "automation"}
    job_doc = db["jobs"].find_one({"userId": user_id, "$or": [{"ReferenceURL": ref}, {"url": ref}]}, {"_id": 1})
    db["jobs"].update_one({"userId": user_id, "$or": [{"ReferenceURL": ref}, {"url": ref}]},
                          {"$push": {"outreach_history": entry}})
    db["hr_contacts"].update_many({"$or": [{"proEmail": email}, {"linkedinEmail": email}]},
                                  {"$set": {"emailSent": "Yes", "status": "OUTREACH_SENT",
                                            "lastEmailSentDate": now.strftime("%Y-%m-%d")},
                                   "$addToSet": {"tags": "OUTREACH_SENT"}})
    thread_id = None
    try:
        import email_tracker
        user_doc = get_user(user_id, db) or {}
        sender_email = ((load_user_email_config(user_doc, primary) or {}).get("email") or "").lower()
        thread_id = email_tracker.record_outbound_email(
            db, user_id=user_id, from_email=sender_email, to_emails=[email],
            subject=item["draft"]["subject"], body_text=item["draft"]["body"],
            message_id=message_id, source="automation",
            job_id=job_doc.get("_id") if job_doc else None, job_ref=ref,
            company=item.get("company") or "", job_title=item.get("title") or "",
            contact_id=item.get("contactId"), archetype=item["draft"].get("archetype"),
            resume_mode="current", sent_at=now,
        )
    except Exception as exc:
        log.debug("email_tracker record failed: %s", exc)
    mongo_client.log_activity(
        "EMAIL_SENT", f"Email sent to {email}",
        f"{'Auto-sent' if auto else 'Sent'} outreach for '{item.get('title')}' at {item.get('company')}. "
        f"Subject: {item['draft']['subject']}",
        metadata={"recipientEmail": email, "company": item.get("company"), "jobTitle": item.get("title"),
                  "subject": item["draft"]["subject"], "messageId": message_id or None,
                  "threadId": thread_id, "jobRef": ref, "queueItemId": str(item["_id"]),
                  "automation": True, "autoSent": bool(auto)},
        color="emerald", user_id=user_id)


def send_queue_item(item, db=None, auto=False, dry_run=None):
    """
    Sends one queue item by SMTP. Returns (ok, message). Enforces the daily cap and dedupe, claims
    the item atomically (status -> sending), then marks it sent (job status Auto-Applied for auto-send,
    Outreach Sent for approved sends) or failed.
    """
    db = db if db is not None else get_db()
    dry_run = is_dry_run() if dry_run is None else dry_run
    item = q.get_item(item, db) if not isinstance(item, dict) or "status" not in item else item
    if not item:
        return False, "Queue item not found"
    if not item.get("contactEmail"):
        return False, "No recipient email"
    if item.get("status") in ("sent", "skipped", "sending"):
        return False, f"Item is already {item['status']}"
    ok, reason = check_send_allowed(item, db, auto=auto)
    if not ok:
        db[st.QUEUE].update_one({"_id": item["_id"]}, {"$set": {"reason": reason, "updatedAt": datetime.utcnow()}})
        return False, reason

    user_doc = get_user(item["userId"], db)
    primary = is_primary_user(item["userId"], db)
    if not item.get("draft") or not item["draft"].get("body"):
        item["draft"] = {k: v for k, v in build_draft(user_doc, load_user_email_config(user_doc, primary),
                                                      item.get("title"), item.get("company"),
                                                      item.get("contactName"), primary=primary).items()
                         if k in ("subject", "body", "source")}

    if dry_run:
        log.info("[dry-run] would send '%s' to %s for %s at %s", item["draft"]["subject"], item["contactEmail"],
                 item.get("title"), item.get("company"))
        return True, "dry-run: not sent"

    claimed = q.claim_for_sending(item["_id"], db, from_statuses=("approved", "pending_approval", "failed")
                                  if not auto else ("pending_approval", "approved"),
                                  contact_email=item["contactEmail"])  # never to an address changed meanwhile
    if not claimed:
        return False, "Item was already claimed or is not sendable"

    from email.utils import make_msgid
    msg_id = ""
    try:
        from scraper_pipeline import resolve_sender
        smtp_cfg, sender_name = resolve_sender(user_doc, _file_email_config())
        if not smtp_cfg:
            raise RuntimeError("No SMTP settings for this user (set them on the Email settings page)")
        domain = (smtp_cfg["email"] or "localhost").split("@")[-1] or "localhost"
        msg_id = make_msgid(idstring="jh", domain=domain).lower()
        msg = EmailMessage()
        msg["Subject"] = item["draft"]["subject"]
        msg["From"] = f"{sender_name} <{smtp_cfg['email']}>" if sender_name else smtp_cfg["email"]
        msg["To"] = item["contactEmail"]
        msg["Message-ID"] = msg_id
        msg.set_content(item["draft"]["body"])
        attachment = load_resume_attachment(user_doc, primary)
        if attachment:
            msg.add_attachment(attachment[1], maintype="application", subtype="pdf", filename=attachment[0])
        _smtp_send(smtp_cfg, msg)
    except Exception as e:
        q.set_status(item["_id"], "failed", db, error=str(e)[:500])
        log.error("Send failed for %s (%s): %s", item.get("title"), item.get("contactEmail"), e)
        return False, f"Send failed: {e}"

    q.set_status(item["_id"], "sent", db, sentAt=datetime.utcnow(), error=None, draft=item["draft"],
                 autoSent=bool(auto), messageId=msg_id)
    try:
        _record_success(item, auto, db, message_id=msg_id)
    except Exception as e:
        log.warning("Email sent but recording it failed: %s", e)
    log.info("Sent outreach to %s for %s at %s", item["contactEmail"], item.get("title"), item.get("company"))
    return True, f"Sent to {item['contactEmail']}"
