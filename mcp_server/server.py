"""AI Job Hunt Agent - Model Context Protocol (MCP) Server

This MCP server exposes the complete AI Job Hunt automation capabilities to
Antigravity v2, Claude Code / Desktop, Cursor, and Codex:
1. analyze_job: Scrape URL / parse text, evaluate CV match, generate outreach drafts, sync DB
2. list_jobs: Query saved jobs with filters (status, score, company)
3. find_hr_contacts: Match recruiters and generate email permutations
4. verify_email: Validate email via DNS MX, SMTP handshake, and catch-all detection
5. generate_application_docs: Create tailored resume and cover letter PDFs/DOCX
6. log_outreach: Record sent outreach, update job status, protect against duplicate sends
7. check_inbox_replies: Check IMAP for recruiter replies and interview requests
8. get_profile_summary: Return candidate profile config and resume summary
"""

import os
import sys
import json
import subprocess
from datetime import datetime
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
def analyze_job(url: str = "", text: str = "", model: str = "llama3.2", fast_mode: bool = False) -> str:
    """Analyze a job posting from a URL or raw text description.
    
    Evaluates CV match score (0-100), acceptance chance %, prep topics,
    extracts recruiter contact info, fetches company intelligence research,
    generates tailored email & WhatsApp outreach drafts, and syncs to MongoDB.
    
    Args:
        url: The web URL of the job posting (e.g., LinkedIn, Indeed, Lever, Greenhouse).
        text: Raw text of the job description if no URL is available.
        model: LLM model identifier (default: "llama3.2").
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
    if model:
        cmd.extend(["--model", model])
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


@server.tool()
def list_jobs(min_score: int = 0, status: str = "", company_query: str = "", limit: int = 20) -> str:
    """List and filter saved jobs from the database.
    
    Args:
        min_score: Minimum CV match score percentage (0-100, default: 0).
        status: Filter by status ('Pending', 'Outreach Sent', 'Completed', 'Filtered').
        company_query: Search substring in company name.
        limit: Maximum number of jobs to return (default: 20).
    """
    results = []
    db = get_db() if mongo_client else None
    
    if db is not None:
        try:
            query: Dict[str, Any] = {}
            if min_score > 0:
                query["Score"] = {"$gte": min_score}
            if status:
                query["Status"] = {"$regex": f"^{status}$", "$options": "i"}
            if company_query:
                query["$or"] = [
                    {"Company": {"$regex": company_query, "$options": "i"}},
                    {"normalized_company": {"$regex": normalize_company_name(company_query), "$options": "i"}}
                ]
            
            cursor = db["jobs"].find(query, {"_id": 0}).sort("updated_at", -1).limit(limit)
            results = list(cursor)
        except Exception as e:
            print(f"MongoDB query error: {e}", file=sys.stderr)
    
    # Fallback to frontend_jobs.json if MongoDB is not available or empty
    if not results:
        json_path = os.path.join(ROOT_DIR, "frontend_jobs.json")
        if os.path.exists(json_path):
            try:
                with open(json_path, "r", encoding="utf-8") as f:
                    all_jobs = json.load(f)
                for j in all_jobs:
                    score = j.get("Score", 0)
                    j_status = j.get("Status", "")
                    j_company = j.get("Company", "")
                    if score < min_score:
                        continue
                    if status and j_status.lower() != status.lower():
                        continue
                    if company_query and company_query.lower() not in j_company.lower():
                        continue
                    results.append(j)
                    if len(results) >= limit:
                        break
            except Exception as e:
                return json.dumps({"success": False, "error": f"JSON fallback error: {e}"})

    # Clean serializable output
    def serialize_val(v):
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

    clean_results = []
    for r in results:
        clean_r = {k: serialize_val(v) for k, v in r.items() if k != "_id"}
        clean_results.append(clean_r)

    return json.dumps({
        "success": True,
        "count": len(clean_results),
        "jobs": clean_results
    }, indent=2, ensure_ascii=False)


@server.tool()
def find_hr_contacts(company_name: str, generate_email_permutations: bool = True) -> str:
    """Find recruiter and hiring contacts for a target company from the HR database.
    
    Args:
        company_name: Name of the company to find recruiters for.
        generate_email_permutations: If True, generates email patterns if direct email is absent.
    """
    if not company_name:
        return json.dumps({"success": False, "error": "company_name is required."})

    norm_comp = normalize_company_name(company_name) if mongo_client else company_name.lower()
    matched_hrs = []
    
    db = get_db() if mongo_client else None
    if db is not None:
        try:
            hr_coll = db["hr_contacts"]
            cursor = hr_coll.find({
                "$or": [
                    {"company_name": {"$regex": company_name, "$options": "i"}},
                    {"normalized_company": norm_comp},
                    {"normalized_company": {"$regex": norm_comp, "$options": "i"}}
                ]
            }, {"_id": 0})
            matched_hrs = list(cursor)
        except Exception as e:
            return json.dumps({"success": False, "error": f"MongoDB HR lookup error: {e}"})

    # Generate plausible email permutations if requested and email is missing
    permutations = []
    if generate_email_permutations and hr_pipeline:
        domain = guess_company_domain(company_name)
        if domain:
            for hr in matched_hrs:
                fn = hr.get("firstName", "")
                ln = hr.get("lastName", "")
                if fn and not hr.get("proEmail"):
                    perms = generate_email_permutations(fn, ln, domain)
                    hr["suggested_email_permutations"] = perms
                    permutations.extend(perms)

    def serialize_val(v):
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

    clean_hrs = [{k: serialize_val(v) for k, v in hr.items() if k != "_id"} for hr in matched_hrs]

    return json.dumps({
        "success": True,
        "company": company_name,
        "normalized_company": norm_comp,
        "count": len(clean_hrs),
        "contacts": clean_hrs
    }, indent=2, ensure_ascii=False)


@server.tool()
def verify_email_contact(email: str) -> str:
    """Verify an email address using DNS MX records, catch-all detection, and SMTP validation.
    
    Args:
        email: The email address to verify (e.g., recruiter@company.com).
    """
    if not email or "@" not in email:
        return json.dumps({"success": False, "error": "A valid email address is required."})

    email_clean = email.strip().lower()

    if email_verifier and hasattr(email_verifier, "verify_single_email"):
        try:
            result = email_verifier.verify_single_email(email_clean)
            if mongo_client:
                status = "verified" if result.get("status") == "deliverable" else "failed"
                record_email_attempt(email_clean, status=status, reason=result.get("reason", ""))
            return json.dumps({"success": True, "email": email_clean, "verification": result}, indent=2)
        except Exception as e:
            return json.dumps({"success": False, "email": email_clean, "error": str(e)})

    # Fallback standard syntax check
    import re
    is_valid = bool(re.match(r'^[\w\.-]+@[\w\.-]+\.\w+$', email_clean))
    return json.dumps({
        "success": True,
        "email": email_clean,
        "verification": {
            "status": "valid_syntax" if is_valid else "invalid_syntax",
            "deliverable": is_valid,
            "note": "Advanced SMTP verification module not loaded; syntax verified."
        }
    }, indent=2)


@server.tool()
def generate_application_docs(company_name: str, job_title: str, job_description: str = "") -> str:
    """Generate tailored resume and cover letter documents (DOCX and PDF) for a specific job.
    
    Files are generated in the 'outputs/' directory.
    
    Args:
        company_name: Name of the target company.
        job_title: Job title being applied for.
        job_description: Key job description text to tailor the resume and cover letter to.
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

        cv_text = ""
        for name in ["my_resume.pdf", "my-cv.pdf", "resume.pdf"]:
            pdf_path = os.path.join(ROOT_DIR, name)
            if os.path.exists(pdf_path):
                cv_text = extract_pdf_text(pdf_path)
                break

        if not cv_text:
            return json.dumps({"success": False, "error": "Master resume PDF not found in project root."})

        # Generate tailored content
        tailored_cv = groq_client.generate_tailored_cv(cv_text, job_title, company_name, job_description)
        cover_letter = groq_client.generate_cover_letter(cv_text, job_title, company_name, job_description)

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
        doc_generator.generate_cl_docx(cover_letter, cl_docx)
        doc_generator.generate_cl_pdf(cover_letter, cl_pdf)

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
    """Record a sent outreach message (email, WhatsApp, LinkedIn) in the database.
    
    Updates the job status to 'Outreach Sent', logs the audit entry to outreach_history,
    and records the recipient to prevent duplicate outreach.
    
    Args:
        job_reference: The ReferenceURL or Title_Company identifier of the job.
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
            db["jobs"].update_one(
                {"$or": [{"ReferenceURL": job_reference}, {"url": job_reference}, {"Title": job_reference}]},
                {
                    "$set": {
                        "Status": status_text,
                        "updated_at": now
                    },
                    "$push": {"outreach_history": entry},
                    "$addToSet": {"sent_emails": recipient.lower()} if channel == "email" else {}
                }
            )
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


@server.tool()
def check_inbox_replies(lookback_hours: int = 48, limit: int = 15) -> str:
    """Inspect the IMAP inbox for recent recruiter responses, interview requests, or status updates.
    
    Args:
        lookback_hours: How many hours back in time to inspect (default: 48).
        limit: Maximum number of recent emails to analyze (default: 15).
    """
    try:
        import email_watcher
        from email_watcher import load_email_config

        config = load_email_config()
        imap_host = config.get("imap_host") or os.getenv("IMAP_HOST")
        imap_user = config.get("imap_user") or os.getenv("EMAIL_USER")
        imap_pass = config.get("imap_pass") or os.getenv("EMAIL_PASSWORD")

        if not imap_host or not imap_user or not imap_pass:
            return json.dumps({
                "success": False,
                "error": "IMAP credentials not configured. Please set IMAP_HOST, EMAIL_USER, and EMAIL_PASSWORD in .env or email_config.json."
            })

        # Run email watcher scan
        results = email_watcher.fetch_recent_responses(lookback_hours=lookback_hours, max_emails=limit)
        return json.dumps({
            "success": True,
            "lookback_hours": lookback_hours,
            "count": len(results),
            "replies": results
        }, indent=2, ensure_ascii=False)

    except Exception as e:
        return json.dumps({"success": False, "error": f"Inbox check failed: {e}"})


@server.tool()
def get_profile_summary() -> str:
    """Retrieve the candidate's profile configuration, key skills, and master CV information."""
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
