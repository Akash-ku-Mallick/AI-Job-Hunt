# Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
# See LICENSE and NOTICE in the repository root for attribution and usage terms.

"""AI Job Hunt Agent - Model Context Protocol (MCP) Server

This MCP server exposes the complete AI Job Hunt automation capabilities to
Antigravity v2, Claude Code / Desktop, Cursor, and Codex:
1. analyze_job: Scrape URL / parse text, evaluate CV match, generate outreach drafts, sync DB
2. list_jobs: Query saved jobs with filters (status, score, company)
3. find_recruiter / find_hr_contacts / recruiter_search_status: one target recruiter + labelled email (hr_finder)
4. verify_email: Validate email via DNS MX, SMTP handshake, and catch-all detection
5. generate_application_docs: Create tailored resume and cover letter PDFs/DOCX
6. log_outreach: Record outreach already sent elsewhere, update job status, protect against duplicates
7. check_inbox_replies: List recruiter replies already classified by email_watcher.py
8. get_profile_summary: Return candidate profile config and resume summary
9. scrape_jobs / scrape_status / stop_scrape: Run the scraper pipeline in the background and follow it
10. get_search_config / update_search_config: Read and edit per-provider search settings (Configs page)
"""

import os
import re
import sys
import json
import subprocess
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

# Ensure root directory is on sys.path
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from dotenv import load_dotenv
load_dotenv(os.path.join(ROOT_DIR, ".env"))

# Import project modules
try:
    import mongo_client
    from mongo_client import (
        get_db,
        normalize_company_name,
        record_sent_email,
        is_email_already_sent,
        record_email_attempt,
        log_activity
    )
except ImportError:
    mongo_client = None

try:
    import hr_pipeline
    from hr_pipeline import guess_company_domain, generate_email_permutations
except ImportError:
    hr_pipeline = None

try:
    import email_verifier
except ImportError:
    email_verifier = None

from mcp.server.mcpserver import MCPServer

# Initialize MCP Server
server = MCPServer("job-hunt-agent")


@server.tool()
def analyze_job(url: str = "", text: str = "", fast_mode: bool = False) -> str:
    """Analyze a job posting from a URL or raw text description.

    Evaluates CV match score (0-100), acceptance chance %, prep topics,
    extracts recruiter contact info, fetches company intelligence research,
    generates tailored email & WhatsApp outreach drafts, and syncs to MongoDB.
    The LLM used is the project default configured for jd_parser.py.

    Args:
        url: The web URL of the job posting (e.g., LinkedIn, Indeed, Lever, Greenhouse).
        text: Raw text of the job description if no URL is available.
        fast_mode: If true, returns quick heuristic extraction without waiting for full AI enrichment.
    """
    if not url and not text:
        return json.dumps({"success": False, "error": "Either 'url' or 'text' must be provided."})

    jd_script = os.path.join(ROOT_DIR, "jd_parser.py")
    python_exe = sys.executable

    cmd = [python_exe, jd_script]
    if url:
        cmd.extend(["--url", url])
    if text:
        cmd.extend(["--text", text])
    if fast_mode:
        cmd.append("--fast")

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=ROOT_DIR,
            timeout=120
        )
        if proc.stdout and proc.stdout.strip():
            # Try to extract the last valid JSON output from stdout
            lines = proc.stdout.strip().splitlines()
            for line in reversed(lines):
                line = line.strip()
                if line.startswith("{") and line.endswith("}"):
                    try:
                        parsed = json.loads(line)
                        return json.dumps(parsed, indent=2, ensure_ascii=False)
                    except json.JSONDecodeError:
                        continue
            return proc.stdout.strip()
        
        return json.dumps({"success": False, "error": proc.stderr.strip() or "No output from parser."})
    except subprocess.TimeoutExpired:
        return json.dumps({"success": False, "error": "Job analysis timed out after 120 seconds."})
    except Exception as e:
        return json.dumps({"success": False, "error": str(e)})


def serialize_val(v):
    """Makes MongoDB values (datetime, ObjectId, nested docs) JSON serializable."""
    if isinstance(v, datetime):
        return v.isoformat()
    try:
        from bson import ObjectId
        if isinstance(v, ObjectId):
            return str(v)
    except ImportError:
        pass
    if isinstance(v, dict):
        return {k: serialize_val(val) for k, val in v.items()}
    if isinstance(v, list):
        return [serialize_val(item) for item in v]
    return v


def primary_user_id(db):
    """The scraper pipeline stores jobs under the primary user, so tools scope to the same user."""
    try:
        return mongo_client.get_primary_user_id(db)
    except Exception:
        return None


# Fields returned by list_jobs; full descriptions are opt-in because they are long
JOB_LIST_FIELDS = [
    "Title", "Company", "Location", "Score", "Status", "Source", "ReferenceURL",
    "DatePosted", "reasoning", "ContactEmail", "sent_emails", "updated_at",
]


@server.tool()
def list_jobs(min_score: int = 0, status: str = "", company_query: str = "", limit: int = 20,
              include_description: bool = False) -> str:
    """List and filter saved jobs from the database (soft-deleted jobs are excluded).

    Args:
        min_score: Minimum CV match score percentage (0-100, default: 0).
        status: Filter by status ('Pending', 'Outreach Sent', 'Completed', 'Filtered').
        company_query: Search substring in company name.
        limit: Maximum number of jobs to return (default: 20).
        include_description: If true, also returns the full job description (long).
    """
    fields = JOB_LIST_FIELDS + (["Description"] if include_description else [])
    results = []
    db = get_db() if mongo_client else None
    db_queried = False

    if db is not None:
        try:
            query: Dict[str, Any] = {"isDeleted": {"$ne": True}}
            user_id = primary_user_id(db)
            if user_id:
                query["userId"] = user_id
            if min_score > 0:
                query["Score"] = {"$gte": min_score}
            if status:
                query["Status"] = {"$regex": f"^{re.escape(status)}$", "$options": "i"}
            if company_query:
                query["$or"] = [
                    {"Company": {"$regex": re.escape(company_query), "$options": "i"}},
                    {"normalized_company": {"$regex": re.escape(normalize_company_name(company_query)), "$options": "i"}}
                ]

            projection = {f: 1 for f in fields}
            projection["_id"] = 0
            cursor = db["jobs"].find(query, projection).sort("updated_at", -1).limit(limit)
            results = list(cursor)
            db_queried = True
        except Exception as e:
            print(f"MongoDB query error: {e}", file=sys.stderr)

    # Fallback to frontend_jobs.json only when MongoDB is unavailable (the file can be stale)
    if not db_queried:
        json_path = os.path.join(ROOT_DIR, "frontend_jobs.json")
        if os.path.exists(json_path):
            try:
                with open(json_path, "r", encoding="utf-8") as f:
                    all_jobs = json.load(f)
                for j in all_jobs:
                    score = j.get("Score") or 0
                    j_status = j.get("Status", "")
                    j_company = j.get("Company", "")
                    if j.get("isDeleted"):
                        continue
                    if score < min_score:
                        continue
                    if status and j_status.lower() != status.lower():
                        continue
                    if company_query and company_query.lower() not in j_company.lower():
                        continue
                    results.append({f: j.get(f) for f in fields if f in j})
                    if len(results) >= limit:
                        break
            except Exception as e:
                return json.dumps({"success": False, "error": f"JSON fallback error: {e}"})

    clean_results = [{k: serialize_val(v) for k, v in r.items() if k != "_id"} for r in results]

    return json.dumps({
        "success": True,
        "count": len(clean_results),
        "jobs": clean_results
    }, indent=2, ensure_ascii=False)


def _finder_user(db):
    return primary_user_id(db) if db is not None else None


@server.tool()
def find_recruiter(job_ref: str = "", company: str = "", title: str = "", text: str = "",
                   wait_seconds: int = 0) -> str:
    """Main entry point: find ONE target recruiter and ONE email for a job (hr_finder, docs/hr_finder.md).

    Give job_ref (the job's ReferenceURL from list_jobs) or company (title and text, e.g. the job post, help
    pick the right person and city). Returns the person (name, title), the email, an `emailLabel`, a one-line
    `reason`, the `evidence` behind it and timings. Fast passes (job post / stored contacts / one AI call) answer
    in well under a second; a slower web search or SMTP check may continue in the background
    (`background.taskId`).

    emailLabel: verified = the mail server accepted the address (not a catch-all) - the ONLY label the
    automation auto-sends; likely = built from the domain's known email pattern, not checked; untested = found
    (job post, CSV, manual) but not checked yet; unverifiable = catch-all domain or the server would not answer;
    invalid = rejected by the mail server (never used). Anything other than verified needs a human to approve.

    Args:
        job_ref: ReferenceURL of a saved job.
        company: Company name (used when there is no job_ref, or to override it).
        title: Job title (optional).
        text: Job post text (optional; an email or recruiter named in it is picked up).
        wait_seconds: 0-45. Wait up to this long for a background task and return its result if it finishes.
    """
    from mcp_server import recruiter_tools as rt
    db = get_db() if mongo_client else None
    res = rt.find_recruiter(job_ref=job_ref, company=company, title=title, text=text, wait_seconds=wait_seconds,
                            user_id=_finder_user(db))
    return json.dumps(serialize_val(res), indent=2, ensure_ascii=False, default=str)


@server.tool()
def recruiter_search_status(task_id: str) -> str:
    """State of a recruiter search started by find_recruiter / find_hr_contacts (background.taskId).
    Returns {state: queued|running|done|failed|none, what, result (same shape as find_recruiter, when done),
    error, updatedAt}."""
    from mcp_server import recruiter_tools as rt
    return json.dumps(serialize_val(rt.search_status(task_id)), indent=2, ensure_ascii=False, default=str)


@server.tool()
def apollo_status() -> str:
    """Status of the Apollo.io source used by find_recruiter's background search: whether a key is set
    (APPOLO_API_KEY / APOLLO_API_KEY; only its last 4 characters are shown), whether Apollo accepts it, plan /
    credit / rate-limit figures when Apollo reports them, which endpoints work on this plan, today's usage
    and the daily credit cap (APOLLO_DAILY_CREDIT_CAP). Makes one free request to Apollo."""
    from mcp_server import recruiter_tools as rt
    db = get_db() if mongo_client else None
    return json.dumps(serialize_val(rt.apollo_status(db)), indent=2, ensure_ascii=False, default=str)


@server.tool()
def find_hr_contacts(company_name: str, include_email_permutations: bool = False,
                     include_phone: bool = False, limit: int = 25, job_title: str = "",
                     job_text: str = "", job_ref: str = "") -> str:
    """Find the recruiter for a target company (routed through hr_finder, see find_recruiter) plus up to 5
    other ranked contacts at that company (name, title, email label) for context.

    Args:
        company_name: Name of the company to find recruiters for.
        include_email_permutations: Deprecated and ignored: guessed addresses are no longer returned. The
            finder builds an address only from the company's known pattern and labels it "likely".
        include_phone: If True, keeps the stored phone number in the returned contact.
        limit: Maximum number of other contacts (capped at 5).
        job_title: Optional job title (helps choose the person).
        job_text: Optional job post text.
        job_ref: Optional ReferenceURL of a saved job.
    """
    from mcp_server import recruiter_tools as rt
    db = get_db() if mongo_client else None
    out = rt.find_hr_contacts(company_name, job_title=job_title, job_text=job_text, job_ref=job_ref,
                              include_phone=include_phone, limit=limit, user_id=_finder_user(db), db=db)
    return json.dumps(serialize_val(out), indent=2, ensure_ascii=False, default=str)


@server.tool()
def verify_email_contact(email: str) -> str:
    """Verify an email address using DNS MX records, catch-all detection, and SMTP validation.
    
    Args:
        email: The email address to verify (e.g., recruiter@company.com).
    """
    if not email or "@" not in email:
        return json.dumps({"success": False, "error": "A valid email address is required."})

    email_clean = email.strip().lower()
    if not re.match(r'^[\w\.\+-]+@[\w\.-]+\.\w+$', email_clean):
        return json.dumps({
            "success": True,
            "email": email_clean,
            "verification": {"status": "invalid_syntax", "deliverable": False},
            "emailLabel": "invalid"
        }, indent=2)

    if not email_verifier:
        return json.dumps({"success": False, "email": email_clean,
                           "error": "email_verifier module unavailable; deliverability NOT checked."})

    domain = email_clean.split("@", 1)[1]
    try:
        mx_hosts = email_verifier.get_mx_records(domain)
        if not mx_hosts:
            verification = {"status": "undeliverable", "deliverable": False,
                            "reason": f"No MX records found for {domain}"}
        else:
            mx = mx_hosts[0]
            catch_all = email_verifier.is_catch_all_domain(domain, mx)
            code, message = email_verifier.smtp_tickle(email_clean, mx)
            if code in (550, 551, 552, 553, 501):
                status, deliverable = "undeliverable", False
            elif code in (250, 251) and not catch_all:
                status, deliverable = "deliverable", True
            elif code in (250, 251) and catch_all:
                # The server accepts any address, so this one can't be confirmed
                status, deliverable = "catch_all", None
            else:
                # Greylisting, blocked port 25 or timeouts: we simply don't know
                status, deliverable = "unknown", None
            verification = {"status": status, "deliverable": deliverable, "mx_host": mx,
                            "is_catch_all": catch_all, "smtp_code": code, "smtp_message": message}
    except Exception as e:
        return json.dumps({"success": False, "email": email_clean, "error": str(e)})

    # our probe could not judge it (blocked network / no answer): ask Verifalia (cached 30 days, daily budget)
    if verification["status"] == "unknown":
        try:
            from hr_finder import verify as hv, verifalia
            if hv.verifalia_enabled():
                db = get_db() if mongo_client else None
                vres, why = verifalia.check(email_clean, db=db)
                if vres:
                    verification.update({
                        "status": vres["verificationStatus"] if vres["verificationStatus"] != "unknown" else "unknown",
                        "deliverable": {"verified": True, "invalid": False}.get(vres["label"]),
                        "is_catch_all": vres["isCatchAll"] or verification.get("is_catch_all"),
                        "verifalia": {"classification": vres["classification"], "status": vres["status"],
                                      "flags": vres["flags"], "cached": bool(vres.get("cached"))}})
                else:
                    verification["verifalia"] = {"skipped": why}
        except Exception as e:  # noqa: BLE001 - the SMTP answer still stands
            verification["verifalia"] = {"skipped": f"error: {type(e).__name__}"}

    if mongo_client and verification["status"] in ("deliverable", "undeliverable"):
        record_email_attempt(email_clean, status="verified" if verification["deliverable"] else "failed",
                             reason=verification.get("reason") or verification.get("smtp_message", ""))

    from mcp_server import recruiter_tools as rt
    return json.dumps({"success": True, "email": email_clean, "verification": verification,
                       "emailLabel": rt.finder_label(verification),
                       "note": "status is the SMTP result; emailLabel uses the find_recruiter vocabulary "
                               "(verified|unverifiable|invalid|untested)."}, indent=2)


@server.tool()
def generate_application_docs(company_name: str, job_title: str, job_description: str = "", user: str = "") -> str:
    """Generate tailored resume and cover letter documents (DOCX and PDF) for a specific job, from the
    user's own resume and contact details stored in their account.

    Files are generated in the 'outputs/' directory.

    Args:
        company_name: Name of the target company.
        job_title: Job title being applied for.
        job_description: Key job description text to tailor the resume and cover letter to.
        user: Optional user id or email; defaults to the primary user.
    """
    if not company_name or not job_title:
        return json.dumps({"success": False, "error": "Both 'company_name' and 'job_title' are required."})

    doc_gen_script = os.path.join(ROOT_DIR, "doc_generator.py")
    python_exe = sys.executable

    # Check if doc_generator can be called or run directly
    try:
        import groq_client
        import doc_generator
        from main import extract_pdf_text, sanitize_folder_name

        from tailor_resume import resolve_cv_text, build_profile_config, normalize_cv_data

        # The user's own resume and contact details from MongoDB (same sources as the dashboard)
        cv_text, profile = "", {}
        db = mongo_client.get_db()
        if db is not None:
            uid = _automation_user(db, user)
            user_doc = db["users"].find_one({"_id": uid}) if uid is not None else None
            if not user_doc:
                return json.dumps({"success": False, "error": f"User not found: {user or 'primary user'}."})
            cv_text = resolve_cv_text(user_doc, db)
            profile = build_profile_config(user_doc)
        else:
            # Database unavailable: fall back to the local master resume
            for name in ["my_resume.pdf", "my-cv.pdf", "resume.pdf"]:
                pdf_path = os.path.join(ROOT_DIR, name)
                if os.path.exists(pdf_path):
                    cv_text = extract_pdf_text(pdf_path)
                    break

        if not cv_text:
            return json.dumps({"success": False, "error": "No resume found. Upload your resume on the dashboard Profile page."})

        # Generate tailored content
        tailored_cv = normalize_cv_data(
            groq_client.generate_tailored_cv(cv_text, job_title, company_name, job_description, profile_config=profile),
            profile)
        cover_letter = groq_client.generate_cover_letter(cv_text, job_title, company_name, job_description,
                                                         profile_config=profile, raise_on_error=True)
        cover_letter.setdefault("subject", f"Application for {job_title} - {company_name}")

        # Output folder
        out_folder_name = sanitize_folder_name(company_name, job_title)
        out_dir = os.path.join(ROOT_DIR, "outputs", out_folder_name)
        os.makedirs(out_dir, exist_ok=True)

        cv_docx = os.path.join(out_dir, f"CV_{company_name}.docx")
        cv_pdf = os.path.join(out_dir, f"CV_{company_name}.pdf")
        cl_docx = os.path.join(out_dir, f"Cover_Letter_{company_name}.docx")
        cl_pdf = os.path.join(out_dir, f"Cover_Letter_{company_name}.pdf")

        doc_generator.generate_cv_docx(tailored_cv, cv_docx)
        doc_generator.generate_cv_pdf(tailored_cv, cv_pdf)
        doc_generator.generate_cl_docx(cover_letter, cl_docx, profile)
        doc_generator.generate_cl_pdf(cover_letter, cl_pdf, profile)

        return json.dumps({
            "success": True,
            "company": company_name,
            "title": job_title,
            "output_directory": out_dir,
            "files": {
                "cv_docx": cv_docx,
                "cv_pdf": cv_pdf,
                "cover_letter_docx": cl_docx,
                "cover_letter_pdf": cl_pdf
            }
        }, indent=2)

    except Exception as e:
        return json.dumps({"success": False, "error": f"Document generation failed: {e}"})


@server.tool()
def log_outreach(
    job_reference: str,
    recipient: str,
    channel: str = "email",
    subject: str = "",
    body: str = "",
    prevent_duplicates: bool = True
) -> str:
    """Record an outreach message that was ALREADY sent by other means (email, WhatsApp, LinkedIn).

    This tool does not send anything. It updates the job status to 'Outreach Sent',
    logs the audit entry to outreach_history, and records the recipient to prevent
    duplicate outreach.

    Args:
        job_reference: The job's ReferenceURL (as returned by list_jobs).
        recipient: The email address or phone number the message was sent to.
        channel: Outreach channel ('email', 'whatsapp', 'linkedin', 'sms').
        subject: Email subject line (if channel is email).
        body: The exact message text sent.
        prevent_duplicates: If True, checks if this recipient was already contacted for this job.
    """
    if not job_reference or not recipient:
        return json.dumps({"success": False, "error": "Both 'job_reference' and 'recipient' are required."})

    # Check for duplicate outreach
    if prevent_duplicates and channel == "email" and mongo_client:
        if is_email_already_sent(job_reference, recipient):
            return json.dumps({
                "success": False,
                "warning": f"Outreach already previously recorded for {recipient} on job '{job_reference}'. No duplicate logged."
            })

    db = get_db() if mongo_client else None
    now = datetime.utcnow()
    date_str = now.strftime("%Y-%m-%d")

    entry = {
        "to": recipient,
        "channel": channel,
        "subject": subject,
        "body": body,
        "sentAt": now.isoformat(),
        "date": date_str
    }

    if db is not None:
        try:
            status_text = "Outreach Sent (WhatsApp)" if channel == "whatsapp" else "Outreach Sent"
            update: Dict[str, Any] = {
                "$set": {
                    "Status": status_text,
                    "updated_at": now
                },
                "$push": {"outreach_history": entry},
            }
            if channel == "email":
                update["$addToSet"] = {"sent_emails": recipient.lower()}
            # Match on the exact reference only; matching on title could update the wrong job
            result = db["jobs"].update_one(
                {"$or": [{"ReferenceURL": job_reference}, {"url": job_reference}]},
                update
            )
            if result.matched_count == 0:
                return json.dumps({
                    "success": False,
                    "error": f"No job found with ReferenceURL '{job_reference}'. Use list_jobs to get the exact ReferenceURL."
                })
            # Log activity event
            log_activity(
                activity_type="outreach_sent",
                title=f"Outreach dispatched via {channel.upper()}",
                description=f"Sent to {recipient} for {job_reference}",
                metadata=entry,
                color="emerald"
            )
        except Exception as e:
            return json.dumps({"success": False, "error": f"MongoDB update error: {e}"})

    # Also record in frontend_jobs.json
    if channel == "email" and mongo_client:
        record_sent_email(job_reference, recipient)

    return json.dumps({
        "success": True,
        "message": f"Successfully recorded {channel} outreach to {recipient}.",
        "entry": entry
    }, indent=2)


# --- Automation worker (docs/automation.md). These tools never send email: the worker does. ---

def _automation_user(db, user: str = ""):
    """An ObjectId string or email selects a user; otherwise the primary user, like the other tools."""
    from bson import ObjectId
    user = (user or "").strip()
    if user:
        if ObjectId.is_valid(user):
            return ObjectId(user)
        doc = db["users"].find_one({"email": user.lower()}, {"_id": 1})
        return doc["_id"] if doc else None
    return primary_user_id(db)


@server.tool()
def run_automation(user: str = "", dry_run: bool = False, sources: str = "", wait_seconds: int = 0) -> str:
    """Start an automation run now: scrape, JD automation, recruiter lookup, then auto-send or queue each job.

    IMPORTANT: a real run may SEND EMAILS AUTOMATICALLY, without asking, for jobs that pass the auto-send
    rules (score >= autoSend.minScore, verified recruiter email, inside active hours, under the daily cap, no
    email to that company in 30 days). Use dry_run=True to preview what would be sent or queued: a dry run
    never scrapes, sends or queues anything.

    If the worker is online the run is handed to it; if it is offline (or for a dry run) a one-off run is
    started in the background on this PC, so the run happens either way. Returns run_id and mode
    ("worker", "one-off" or "dry-run"); follow it with automation_run_status(run_id). Refuses to start a
    one-off run while another scrape or run is active.

    Args:
        user: Optional user id or email; defaults to the primary user.
        dry_run: True = preview only (no scrape, no email, nothing queued).
        sources: Optional one-run override of the saved sources, e.g. "linkedin,naukri"
                 (linkedin, indeed, hirist, naukri). Empty = the automation settings' sources.
        wait_seconds: 0-50. Wait up to this long and include the run status if it finishes in time
                      (useful for dry runs); otherwise the reply says it is still running.
    """
    db = get_db() if mongo_client else None
    if db is None:
        return json.dumps({"success": False, "error": "MongoDB is not available."})
    uid = _automation_user(db, user)
    if uid is None:
        return json.dumps({"success": False, "error": f"User '{user}' not found."})
    from mcp_server import automation_tools
    return json.dumps(serialize_val(automation_tools.start_run(db, uid, dry_run=dry_run, sources=sources,
                                                               wait_seconds=wait_seconds)),
                      indent=2, ensure_ascii=False)


@server.tool()
def automation_run_status(run_id: str = "", user: str = "") -> str:
    """Progress and results of an automation run (the latest one when run_id is empty).

    Returns status (queued, running, ok, error, auth_required, skipped, expired, failed), phase
    (queued, scraping, processing, done) with phaseDetail (e.g. "job 4/12: Frontend Dev @ Acme"), elapsed
    seconds, summary counts, the emails that were auto-sent (title, company, contactEmail), the jobs waiting
    for a decision (queueId, title, company, score, reason, contactEmail) - resolve each with
    resolve_queue_item(queueId, "send" | "skip", email?) - errors, a login-required notice, dryRun, nextRunAt
    and, for one-off runs, the last log lines and whether the process is still alive.

    Args:
        run_id: A run_id from run_automation, or a commandId; empty = the latest run.
        user: Optional user id or email; defaults to the primary user.
    """
    db = get_db() if mongo_client else None
    if db is None:
        return json.dumps({"success": False, "error": "MongoDB is not available."})
    uid = _automation_user(db, user)
    if uid is None:
        return json.dumps({"success": False, "error": f"User '{user}' not found."})
    from mcp_server import automation_tools
    return json.dumps(serialize_val(automation_tools.run_status(db, uid, run_id)), indent=2, ensure_ascii=False)


@server.tool()
def automation_status(user: str = "") -> str:
    """Automation settings, the current/last run (id, phase, summary), worker heartbeat age, emails sent
    today, pending queue counts and the number of commands still waiting for the worker.

    Args:
        user: Optional user id or email; defaults to the primary user.
    """
    db = get_db() if mongo_client else None
    if db is None:
        return json.dumps({"success": False, "error": "MongoDB is not available."})
    uid = _automation_user(db, user)
    if uid is None:
        return json.dumps({"success": False, "error": f"User '{user}' not found."})
    from automation import settings as auto_settings
    from automation import queue as auto_queue
    settings = auto_settings.load_settings(uid, db)
    settings.pop("telegramOffset", None)
    hb = db["automation_heartbeat"].find_one({"_id": "worker"}) or {}
    age = (datetime.utcnow() - hb["updatedAt"]).total_seconds() if hb.get("updatedAt") else None
    last_run = db["automation_runs"].find_one({"userId": uid}, {"log": 0, "items": 0}, sort=[("startedAt", -1)])
    counts = auto_queue.status_counts(uid, db)
    from mcp_server import automation_tools
    extras = automation_tools.status_extras(db, uid)
    return json.dumps(serialize_val({
        "success": True,
        "userId": uid,
        "settings": settings,
        "lastRun": last_run,
        "run": extras["run"],
        "pendingCommands": extras["pendingCommands"],
        "commandTtlSeconds": extras["commandTtlSeconds"],
        "heartbeatAgeSeconds": age,
        "workerOnline": age is not None and age < 120,
        "sentToday": auto_settings.sent_today_count(uid, db),
        "dailyEmailCap": settings.get("dailyEmailCap"),
        "queue": {k: counts[k] for k in ("pending_email", "pending_approval", "approved", "failed")},
    }), indent=2, ensure_ascii=False)


@server.tool()
def list_automation_queue(status: str = "pending_approval", limit: int = 20, user: str = "") -> str:
    """List automation queue items (jobs waiting for a send/skip decision or already handled).

    Args:
        status: pending_email, pending_approval, approved, sending, sent, skipped, failed, or "all".
        limit: Maximum items (default 20).
        user: Optional user id or email; defaults to the primary user.
    """
    db = get_db() if mongo_client else None
    if db is None:
        return json.dumps({"success": False, "error": "MongoDB is not available."})
    uid = _automation_user(db, user)
    if uid is None:
        return json.dumps({"success": False, "error": f"User '{user}' not found."})
    from automation import queue as auto_queue
    status = (status or "").strip()
    if status and status != "all" and status not in auto_queue.STATUSES:
        return json.dumps({"success": False, "error": f"Unknown status '{status}'."})
    items = auto_queue.list_items(uid, None if status in ("", "all") else status, limit=limit, db=db)
    out = []
    for it in items:
        it = serialize_val(it)
        it["id"] = it.pop("_id", None)
        if it.get("draft"):
            it["draft"]["body"] = (it["draft"].get("body") or "")[:600]
        out.append(it)
    return json.dumps({"success": True, "count": len(out), "items": out}, indent=2, ensure_ascii=False)


@server.tool()
def resolve_queue_item(item_id: str, action: str, email: str = "") -> str:
    """Decide on a queued job. "send" marks it approved (the worker sends it within ~15 s);
    "skip" marks it skipped. Pass email to set/replace the recruiter address (stored unverified).

    Args:
        item_id: The queue item id (from list_automation_queue).
        action: "send" or "skip".
        email: Optional recruiter email to use.
    """
    db = get_db() if mongo_client else None
    if db is None:
        return json.dumps({"success": False, "error": "MongoDB is not available."})
    from automation import queue as auto_queue
    from automation.contacts import valid_email
    action = (action or "").strip().lower()
    if action not in ("send", "skip"):
        return json.dumps({"success": False, "error": "action must be 'send' or 'skip'."})
    item = auto_queue.get_item(item_id, db)
    if not item or item.get("userId") != primary_user_id(db):
        return json.dumps({"success": False, "error": f"Queue item '{item_id}' not found."})
    fields = {}
    if email:
        email = email.strip().lower()
        if not valid_email(email):
            return json.dumps({"success": False, "error": f"'{email}' is not a valid email address."})
        fields.update(contactEmail=email, emailVerified=False)
    if action == "skip":
        updated = auto_queue.set_status(item["_id"], "skipped", db, reason="Skipped via MCP", **fields)
    else:
        if not (fields.get("contactEmail") or item.get("contactEmail")):
            return json.dumps({"success": False, "error": "No recruiter email; pass email=..."})
        updated = auto_queue.set_status(item["_id"], "approved", db, reason="Approved via MCP", **fields)
    if not updated:
        return json.dumps({"success": False, "error": f"Item is '{item.get('status')}' and cannot be changed to that."})
    return json.dumps({"success": True, "id": str(updated["_id"]), "status": updated["status"],
                       "contactEmail": updated.get("contactEmail"),
                       "note": "The worker sends approved items within ~15 s." if action == "send" else ""})


# --- Scraping and search settings (logic in mcp_server/scrape_tools.py) ---

from mcp_server import scrape_tools  # noqa: E402


def _scrape_db_user():
    """(db, primary user id) - db is None in local no-database mode."""
    db = get_db() if mongo_client else None
    return db, (primary_user_id(db) if db is not None else None)


def _dump(obj) -> str:
    return json.dumps(serialize_val(obj), indent=2, ensure_ascii=False)


@server.tool()
def scrape_jobs(sources: List[str] | str = "", max_jobs: int = 25, workers: int = 3,
                role: str = "", location: str = "") -> str:
    """Start a background job scrape (LinkedIn / Indeed / Hirist / Naukri) for the primary user.

    Runs scraper_pipeline.py detached (scrape -> tier-1 heuristic filter -> LLM scoring -> save qualified
    jobs to MongoDB) and returns immediately with a run_id. Poll scrape_status(run_id) to follow it; runs take
    several minutes. Refuses to start while another scrape is running (dashboard pipeline, automation worker
    run, or an earlier MCP scrape). It never sends email.

    role / location are a ONE-RUN override: saved search settings are NOT changed. To change what future
    scrapes search for, use update_search_config instead.
    Examples:
      "search React jobs in Pune now"        -> scrape_jobs(role="React Developer", location="Pune")
      "scrape naukri and linkedin"           -> scrape_jobs(sources=["naukri", "linkedin"])
      "always look for React jobs in Pune"   -> update_search_config(...) then scrape_jobs()

    Args:
        sources: Providers to run: any of linkedin, indeed, hirist, naukri (list or "linkedin,naukri"; "all").
            Empty = every enabled provider that has a role / search URL configured (with role=..., every
            enabled provider).
        max_jobs: Max raw jobs per provider for this run (1-200, default 25).
        workers: Parallel LLM-scoring workers (1-8, default 3).
        role: Optional job title / keywords for this run only (e.g. "React Developer").
        location: Optional location for this run only (e.g. "Pune"). With LinkedIn, an override collapses
            its several search targets into one for this run; a saved custom search URL is ignored.
    """
    db, uid = _scrape_db_user()
    doc = scrape_tools.load_config_doc(db, uid) if db is not None else None
    return _dump(scrape_tools.start_scrape(uid, doc, sources, max_jobs, workers, role, location))


@server.tool()
def scrape_status(run_id: str = "") -> str:
    """Progress of the latest scrape (or the given run_id): running / finished / failed / stopped.

    Returns elapsed time, counts parsed from the log (raw scraped per source, tier-1 passed, qualified,
    newly saved), the last ~25 log lines (secrets stripped) and any login problems ([AUTH_REQUIRED], e.g. the
    LinkedIn authwall) that need the user to log in again. Without an MCP run it reports the dashboard's run.
    After a finished run, use list_jobs to see the saved jobs.

    Args:
        run_id: A run_id from scrape_jobs; empty = the latest MCP scrape.
    """
    return _dump(scrape_tools.scrape_status(run_id))


@server.tool()
def stop_scrape(run_id: str = "", force: bool = False) -> str:
    """Stop a running scrape started by scrape_jobs (kills the pipeline and its browser processes).

    Only MCP-started runs are stopped unless force=True, which also stops a pipeline started from the
    dashboard. It never stops the automation worker itself.

    Args:
        run_id: The run to stop; empty = the latest MCP scrape.
        force: Also stop a dashboard-started pipeline.
    """
    return _dump(scrape_tools.stop_scrape(run_id, force))


@server.tool()
def search_config_help(source: str = "") -> str:
    """Help: list the search-setting keys that can be changed, with meaning, example value and aliases.

    Use this whenever the user asks for help with search settings or filters, e.g. "what keys can I set?",
    "what options does Naukri have?", "help with search config", "which fields can I change?". It reads
    nothing from the database; use get_search_config to see the current values.

    Args:
        source: linkedin, indeed, hirist or naukri for that provider's keys; empty for an overview of all four.
    """
    return _dump(scrape_tools.search_config_help(source))


@server.tool()
def get_search_config(source: str) -> str:
    """Show the saved search settings for one provider (what the Configs page shows; secrets masked).

    LinkedIn has several search targets in `searches` (each with role, location, workMode, salary...);
    the others have one role/location. Call this before update_search_config to see current values and
    LinkedIn target indexes.

    Args:
        source: linkedin, indeed, hirist or naukri.
    """
    source = (source or "").strip().lower()
    if source not in scrape_tools.PROVIDERS:
        return _dump({"success": False,
                      "error": f"Unknown source '{source}'. Use one of {list(scrape_tools.PROVIDERS)}."})
    db, uid = _scrape_db_user()
    cfg, storage = scrape_tools.get_provider_config(source, db, uid)
    doc = scrape_tools.load_config_doc(db, uid) if db is not None else None
    return _dump({"success": True, "source": source, "userId": uid, "storage": storage,
                  "enabled": cfg.get("isEnabled") is not False,
                  "hasSearchCriteria": scrape_tools.has_search_criteria(cfg),
                  "selectedOnDashboard": bool(((doc or {}).get("selectedSources") or {}).get(source, False)),
                  "editableFields": scrape_tools.allowed_fields(source),
                  "config": scrape_tools.mask_secrets(cfg)})


@server.tool()
def update_search_config(source: str, changes: Dict[str, Any], target_index: Optional[int] = None) -> str:
    """Change the saved search settings for one provider (same storage as the dashboard's Configs page).

    Applies a partial update, validates and coerces values, and returns a before/after diff. Only these
    fields can be edited: role, location (alias locations, list ok), workMode, experience (naukri; hirist
    as "2-5" -> minexp/maxexp), datePosted (max age in days -> indeed fromage / hirist posting / naukri
    jobAge; not linkedin), fromage, radius, posting, jobAge, minexp, maxexp, salaryMin, salaryCurrency
    (INR/USD), salaryPeriod (Monthly/Yearly), minScore (0-100), maxJobs (1-200), llmModel,
    customInstructions, isEnabled (alias enabled), customUrl (alias searchUrl; overrides role/location -
    set "" to clear). Unknown fields are rejected with the allowed list. If unsure which keys exist, call
    search_config_help(source) first.

    LinkedIn keeps several targets in `searches`: target_index picks one (default 0); pass
    target_index = number of targets to append a new target (needs a role). Target 0 is mirrored to the
    root fields like the dashboard does.
    Examples:
      "look for React jobs in Pune on LinkedIn" -> update_search_config("linkedin", {"role": "React Developer", "location": "Pune"})
      "also search Node jobs in Bengaluru"      -> update_search_config("linkedin", {"role": "Node.js Developer", "location": "Bengaluru"}, target_index=<len(searches)>)
      "only Naukri jobs from the last 7 days, 3 yrs exp" -> update_search_config("naukri", {"datePosted": 7, "experience": 3})
      "disable Indeed"                          -> update_search_config("indeed", {"enabled": False})
    For a one-off search without saving, use scrape_jobs(role=..., location=...) instead.

    Args:
        source: linkedin, indeed, hirist or naukri.
        changes: Object of field -> new value, e.g. {"role": "React Developer", "location": "Pune", "minScore": 70}.
        target_index: LinkedIn only - which search target to edit (0-based; = count appends a new one).
    """
    source = (source or "").strip().lower()
    db, uid = _scrape_db_user()
    if db is not None and uid is None:
        return _dump({"success": False, "error": "No user found in the database."})
    try:
        if source not in scrape_tools.PROVIDERS:
            raise ValueError(f"Unknown source '{source}'. Use one of {list(scrape_tools.PROVIDERS)}.")
        current, storage = scrape_tools.get_provider_config(source, db, uid)
        new, diff = scrape_tools.apply_config_changes(source, current, changes, target_index)
    except ValueError as e:
        return _dump({"success": False, "error": str(e)})
    if not diff:
        return _dump({"success": True, "source": source, "changed": False, "message": "Nothing changed."})
    saved_to = scrape_tools.save_provider_config(source, new, db, uid)
    return _dump({"success": True, "source": source, "changed": True, "savedTo": saved_to,
                  "diff": scrape_tools.mask_secrets(diff),
                  "searches": [{"index": i, "role": s.get("role"), "location": s.get("location")}
                               for i, s in enumerate(new.get("searches") or [])] or None,
                  "note": "Saved. The dashboard's Configs page shows it after a refresh; the next scrape uses it."})


@server.tool()
def check_inbox_replies(lookback_hours: int = 48, limit: int = 15) -> str:
    """List recent recruiter replies, interview requests, or status updates.

    Reads the replies that email_watcher.py has already fetched and classified
    (MongoDB 'received_emails'). Run the email watcher to pull new mail into it.

    Args:
        lookback_hours: How many hours back in time to inspect (default: 48).
        limit: Maximum number of replies to return (default: 15).
    """
    db = get_db() if mongo_client else None
    if db is None:
        return json.dumps({"success": False, "error": "MongoDB is not available."})

    try:
        since = datetime.utcnow() - timedelta(hours=lookback_hours)
        cursor = db["received_emails"].find(
            {"created_at": {"$gte": since}},
            {"_id": 0, "fromAddress": 1, "fromName": 1, "subject": 1, "dateReceived": 1,
             "bodySnippet": 1, "matchedJobId": 1, "classification": 1, "created_at": 1}
        ).sort("created_at", -1).limit(limit)
        replies = []
        for r in cursor:
            r = {k: serialize_val(v) for k, v in r.items()}
            r["bodySnippet"] = (r.get("bodySnippet") or "")[:500]
            replies.append(r)
        return json.dumps({
            "success": True,
            "lookback_hours": lookback_hours,
            "count": len(replies),
            "replies": replies,
            "note": "Only mail already processed by email_watcher.py is included."
        }, indent=2, ensure_ascii=False)
    except Exception as e:
        return json.dumps({"success": False, "error": f"Inbox check failed: {e}"})


@server.tool()
def get_profile_summary(user: str = "") -> str:
    """Retrieve the candidate's profile from their account: contact details, resume (and the AI candidate
    profile built from it), outreach email setup, target roles/locations from their saved searches, and
    automation settings.

    Args:
        user: Optional user id or email; defaults to the primary user.
    """
    db = mongo_client.get_db()
    if db is not None:
        uid = _automation_user(db, user)
        user_doc = db["users"].find_one({"_id": uid}) if uid is not None else None
        if not user_doc:
            return json.dumps({"success": False, "error": f"User not found: {user or 'primary user'}."})

        searches = []
        providers = (mongo_client.get_user_search_config(uid, db) or {}).get("providers") or {}
        for source, cfg in providers.items():
            cfg = cfg or {}
            for s in (cfg.get("searches") or [cfg]):
                if s.get("role") or s.get("location"):
                    searches.append({"source": source, "enabled": cfg.get("isEnabled", True),
                                     "role": s.get("role", ""), "location": s.get("location", "")})

        resume = user_doc.get("resume") or {}
        email_cfg = user_doc.get("emailConfig") or {}
        auto = db["automation_settings"].find_one({"userId": uid}) or {}
        return json.dumps({
            "success": True,
            "source": "mongodb",
            "userId": str(uid),
            "profile": {k: user_doc.get(k) or "" for k in ("name", "email", "phone", "location", "linkedin", "github")},
            "resume": {
                "uploaded": bool(resume.get("publicId")),
                "url": resume.get("url") or "",
                "uploadedAt": serialize_val(resume.get("uploadedAt") or user_doc.get("resumeContextUpdatedAt")),
                "fullTextStored": bool(user_doc.get("resumeText")),
            },
            # AI candidate profile built from the resume at upload (skills, experience, projects)
            "candidateProfile": user_doc.get("resumeContext") or "",
            "outreachEmail": {"configured": bool(email_cfg.get("email") and email_cfg.get("password")),
                              "sender": email_cfg.get("email") or ""},
            "target_roles": sorted({s["role"] for s in searches if s["role"]}),
            "location_preferences": sorted({s["location"] for s in searches if s["location"]}),
            "searches": searches,
            "automation": {"enabled": bool(auto.get("enabled")), "paused": bool(auto.get("paused")),
                           "autoSend": (auto.get("autoSend") or {}).get("enabled", False)},
        }, indent=2, default=str)

    # Database unavailable: local profile_config.json / master resume
    config_path = os.path.join(ROOT_DIR, "profile_config.json")
    profile = {}
    if os.path.exists(config_path):
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                profile = json.load(f)
        except Exception:
            pass

    # Check for master CV
    cv_path = None
    for name in ["my_resume.pdf", "my-cv.pdf", "resume.pdf"]:
        p = os.path.join(ROOT_DIR, name)
        if os.path.exists(p):
            cv_path = p
            break

    return json.dumps({
        "success": True,
        "profile": profile,
        "resume_path": cv_path,
        "resume_exists": bool(cv_path),
        "target_roles": profile.get("target_roles", ["Software Engineer", "Full Stack Developer"]),
        "location_preferences": profile.get("locations", ["Bengaluru", "Gurugram", "Noida", "Remote"])
    }, indent=2)


def main():
    """Runs the MCP server over standard input/output (Stdio)."""
    server.run(transport="stdio")


if __name__ == "__main__":
    main()
