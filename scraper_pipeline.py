# Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
# See LICENSE and NOTICE in the repository root for attribution and usage terms.

import io
import os
import json
import sys
import time
import argparse
import subprocess
from scraper_engine.utils import JD_PARSER_TIMEOUT
from datetime import datetime
import requests
from bson import ObjectId
from dotenv import load_dotenv
from pypdf import PdfReader
from scraper_engine import registry, tier1_heuristic_prefilter, tier2_parallel_llm_filter
from scraper_engine.base import ScraperAuthError, ScraperError, mark_auth_required, clear_auth_required
from scraper_engine.pipeline_events import emit_pipeline_event, reset_events
from mongo_client import (upsert_scraped_job, update_job_status, record_sent_email, get_db,
                          get_user_search_config, get_primary_user_id, DEFAULT_SEARCH_CONFIG)
from cloudinary_utils import cloudinary_signed_download_url

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

def extract_pdf_text_from_bytes(data: bytes) -> str:
    reader = PdfReader(io.BytesIO(data))
    return "".join((page.extract_text() or "") + "\n" for page in reader.pages)

def get_user_resume_context(user_doc: dict, db) -> str:
    """
    Returns the user's AI resume context (users.resumeContext, built at upload time).
    Users who uploaded before that existed get it built once here and saved, so the
    resume PDF is never downloaded again on later runs.
    """
    context = (user_doc.get("resumeContext") or "").strip()
    if context:
        return context
    resume_text = load_user_resume_text(user_doc)
    if not resume_text:
        return ""
    from resume_context import build_resume_context
    result = build_resume_context(resume_text)
    if result["context"] and db is not None:
        db["users"].update_one(
            {"_id": user_doc["_id"]},
            {"$set": {"resumeContext": result["context"], "resumeContextSource": result["source"],
                      "resumeContextUpdatedAt": datetime.utcnow()}}
        )
        print(f"Saved resume context for {user_doc.get('email')} (built once from the uploaded PDF).")
    return result["context"]

def load_user_resume_text(user_doc: dict) -> str:
    """Downloads the user's uploaded resume (Cloudinary) and returns its text."""
    resume = (user_doc or {}).get("resume") or {}
    urls = [cloudinary_signed_download_url(resume.get("publicId"), resume.get("format") or "pdf"), resume.get("url")]
    last_error = None
    for url in filter(None, urls):
        try:
            resp = requests.get(url, timeout=30)
            resp.raise_for_status()
            return extract_pdf_text_from_bytes(resp.content)
        except Exception as e:
            last_error = e
    if last_error:
        print(f"Warning: Could not load resume for user {user_doc.get('email')}: {last_error}", file=sys.stderr)
    return ""

def has_search_criteria(cfg: dict) -> bool:
    """A provider only runs when the user configured what to search for."""
    if not cfg:
        return False
    if (cfg.get("role") or "").strip() or (cfg.get("customUrl") or "").strip():
        return True
    # Wellfound uses tag IDs instead of a role string
    if (cfg.get("roleTagIds") or "").strip() or (cfg.get("skillTagIds") or "").strip():
        return True
    return any((s.get("role") or "").strip() for s in (cfg.get("searches") or []) if isinstance(s, dict))

def apply_search_override(cfg: dict, role: str = "", location: str = "") -> dict:
    """Returns a copy of a provider config with role/location replaced for this run only (never saved).
    A custom search URL would ignore the override, so it is dropped for the run."""
    cfg = dict(cfg or {})
    if role:
        cfg["role"] = role
    if location:
        cfg["location"] = location
    cfg["customUrl"] = ""
    searches = [s for s in (cfg.get("searches") or []) if isinstance(s, dict)]
    if searches:
        target = dict(searches[0])
        target.update({k: v for k, v in (("role", role), ("location", location)) if v})
        cfg["searches"] = [target]
    return cfg

def resolve_sender(user_doc: dict, file_email_cfg: dict) -> tuple:
    """
    Returns (smtp_config, sender_name) for auto-apply emails.
    A user run only ever sends from that user's own email settings.
    """
    if user_doc is not None:
        cfg = user_doc.get("emailConfig") or {}
        ready = all(cfg.get(k) for k in ("host", "email", "password"))
        return (cfg if ready else None), (user_doc.get("name") or "")
    ready = bool(file_email_cfg and file_email_cfg.get("testPassed"))
    profile = load_json_config(os.path.join(os.path.dirname(os.path.abspath(__file__)), "profile_config.json"))
    return (file_email_cfg if ready else None), profile.get("name", "")

def extract_pdf_text(pdf_path: str) -> str:
    if not os.path.exists(pdf_path):
        for alt in ["my_resume.pdf", "my-cv.pdf", "resume.pdf", "cv.pdf", "master_cv.pdf"]:
            if os.path.exists(alt):
                pdf_path = alt
                break
    if not os.path.exists(pdf_path):
        return ""
    try:
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            pt = page.extract_text()
            if pt:
                text += pt + "\n"
        return text
    except Exception as e:
        print(f"Warning: Could not read CV PDF '{pdf_path}': {e}", file=sys.stderr)
        return ""

def load_json_config(filename: str) -> dict:
    if os.path.exists(filename):
        try:
            with open(filename, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"Warning: Error loading {filename}: {e}")
    return {}

def run_auto_apply_for_job(job: dict, cv_text: str, email_config, sender_name: str, root_dir: str, user_id=None):
    """email_config is the sender's ready-to-use SMTP config, or None to skip sending."""
    title = job.get("Title", "")
    company = job.get("Company", "")
    ref_url = job.get("ReferenceURL", "")
    
    print(f"\n[Auto-Apply Engine] Processing newly scraped job: '{title}' at {company}...")
    emit_pipeline_event(
        "auto_apply",
        "auto_apply_start",
        worker_id="auto-apply",
        title=title,
        company=company,
    )
    try:
        # Run jd_parser.py in fast / deep mode
        venv_py_win = os.path.join(root_dir, 'venv', 'Scripts', 'python.exe')
        python_cmd = venv_py_win if os.path.exists(venv_py_win) else sys.executable
        
        args = [python_cmd, os.path.join(root_dir, 'jd_parser.py')]
        if ref_url:
            args.extend(['--url', ref_url])
        else:
            args.extend(['--text', job.get("Description", "")])
            
        try:
            parser_proc = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", cwd=root_dir,
                                         timeout=JD_PARSER_TIMEOUT)
        except subprocess.TimeoutExpired:
            print(f"  -> jd_parser timed out after {JD_PARSER_TIMEOUT}s; continuing without parsed contacts.")
            parser_proc = subprocess.CompletedProcess(args=args, returncode=124, stdout="", stderr="")
        if parser_proc.returncode not in (0, 124) or (parser_proc.stderr or "").strip():
            print(f"  -> jd_parser exited with code {parser_proc.returncode}. stderr (tail): {(parser_proc.stderr or '').strip()[-800:]}")

        contact_email = ""
        if parser_proc.stdout:
            try:
                j_start = parser_proc.stdout.find('{')
                j_end = parser_proc.stdout.rfind('}')
                if j_start != -1 and j_end != -1:
                    parse_data = json.loads(parser_proc.stdout[j_start:j_end+1])
                    contact_email = parse_data.get("extractedEmail") or ""
                    if not contact_email and parse_data.get("matchedContacts"):
                        for c in parse_data["matchedContacts"]:
                            if c.get("proEmail"):
                                contact_email = c["proEmail"]
                                break
            except Exception as parse_err:
                print(f"  -> Could not parse jd_parser JSON output: {parse_err}")
                
        if not contact_email:
            contact_email = job.get("ContactEmail", "")
            
        if contact_email and email_config and sender_name:
            print(f"  -> Contact email resolved: {contact_email}. Sending outreach email...")
            import smtplib
            from email.message import EmailMessage

            msg = EmailMessage()
            msg['Subject'] = f"Application for {title} - {sender_name}"
            msg['From'] = f"{sender_name} <{email_config['email']}>"
            msg['To'] = contact_email

            body = f"Dear {company} Hiring Team,\n\nI am writing to express my strong interest in the {title} role at {company}. My experience aligns closely with the requirements of this role.\n\nBest regards,\n{sender_name}"
            msg.set_content(body)
            
            port = int(email_config.get('port', 587))
            smtp_cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
            with smtp_cls(email_config['host'], port, timeout=30) as server:
                if port != 465:
                    server.starttls()
                server.login(email_config['email'], email_config['password'])
                server.send_message(msg)
            
            update_job_status(ref_url, "Auto-Applied", extra_data={"ContactEmail": contact_email, "autoApplied": True}, user_id=user_id)
            record_sent_email(ref_url, contact_email, user_id=user_id)
            print(f"  -> [SUCCESS] Auto-Apply email sent to {contact_email}!")
            emit_pipeline_event(
                "auto_apply",
                "auto_apply_sent",
                worker_id="auto-apply",
                title=title,
                company=company,
                message=contact_email,
            )
        else:
            status_label = "Enriched (No Email)" if not contact_email else "Pending Outreach"
            update_job_status(ref_url, status_label, extra_data={"ContactEmail": contact_email}, user_id=user_id)
            print(f"  -> {status_label}. Saved to database.")
            emit_pipeline_event(
                "auto_apply",
                "auto_apply_done",
                worker_id="auto-apply",
                title=title,
                company=company,
                message=status_label,
            )

    except Exception as err:
        print(f"  -> Auto-Apply failed for '{title}': {err}")
        update_job_status(ref_url, "Failed", error=str(err), user_id=user_id)
        emit_pipeline_event(
            "auto_apply",
            "auto_apply_failed",
            worker_id="auto-apply",
            title=title,
            company=company,
            message=str(err),
        )


def main():
    sys.stdout.reconfigure(line_buffering=True)
    parser = argparse.ArgumentParser(description="Pluggable AI Scraper & 2-Tier Filtering Pipeline")
    parser.add_argument("--sources", nargs="+", default=["linkedin"], help="Scraper providers to execute (e.g. linkedin, indeed)")
    parser.add_argument("--auto-apply", action="store_true", help="Automatically trigger JD parsing and email dispatch for qualified jobs")
    parser.add_argument("--workers", type=int, default=4, help="Parallel workers for fast LLM filtering")
    parser.add_argument("--max-jobs-per-source", type=int, default=25, help="Max raw jobs to scrape per provider")
    parser.add_argument("--user-id", default=None, help="Run for this user: their search config, resume and job list")
    parser.add_argument("--role", default="", help="One-run override of the searched role (saved configs are not changed)")
    parser.add_argument("--location", default="", help="One-run override of the searched location (saved configs are not changed)")
    parser.add_argument("--max-jobs", type=int, default=None, help="Max raw jobs per provider; overrides the provider's maxJobs")
    args = parser.parse_args()

    root_dir = os.path.dirname(os.path.abspath(__file__))
    run_started = time.monotonic()
    reset_events()
    print("=" * 70)
    print("   AI JOB HUNT: PLUGGABLE SCRAPER & 2-TIER FILTERING PIPELINE")
    print("=" * 70)
    print(f"Target Sources: {args.sources} | Auto-Apply: {args.auto_apply} | Workers: {args.workers}")
    emit_pipeline_event(
        "init",
        "started",
        meta={"sources": [s.lower() for s in args.sources], "autoApply": bool(args.auto_apply), "workers": int(args.workers)},
    )

    # 1. Resolve which user this run belongs to
    user_oid = None
    user_doc = None
    if args.user_id:
        db = get_db()
        try:
            user_oid = ObjectId(args.user_id)
        except Exception:
            print(f"Invalid --user-id '{args.user_id}'. Exiting pipeline.")
            sys.exit(1)
        user_doc = db["users"].find_one({"_id": user_oid}) if db is not None else None
        if not user_doc:
            print(f"User {args.user_id} not found. Exiting pipeline.")
            sys.exit(1)
        print(f"Running for user: {user_doc.get('name')} <{user_doc.get('email')}>")

    # 2. Load CV text (a user run only ever uses that user's own resume)
    if user_doc is not None:
        cv_text = get_user_resume_context(user_doc, get_db())
        if cv_text:
            print(f"Loaded {user_doc.get('name')}'s resume context ({len(cv_text)} characters).")
        else:
            print("Warning: No resume found for this user; jobs will be scored on the search criteria only.")
    else:
        cv_text = extract_pdf_text(os.path.join(root_dir, "my_resume.pdf"))
        if cv_text:
            print(f"Loaded Master CV ({len(cv_text)} characters).")

    # 3. Load configurations from MongoDB (user_search_configs)
    user_search_config = get_user_search_config(user_id=user_oid)
    providers_cfg = user_search_config.get("providers", {})

    if user_oid is not None:
        # Never fall back to the shared *_config.json files: they hold another user's settings
        default_providers = DEFAULT_SEARCH_CONFIG.get("providers", {})
        provider_cfg = lambda name: providers_cfg.get(name) or default_providers.get(name, {})
    else:
        provider_cfg = lambda name: providers_cfg.get(name) or load_json_config(os.path.join(root_dir, f"{name}_config.json"))

    linkedin_cfg = provider_cfg("linkedin")
    indeed_cfg = provider_cfg("indeed")
    hirist_cfg = provider_cfg("hirist")
    naukri_cfg = provider_cfg("naukri")
    wellfound_cfg = provider_cfg("wellfound")
    greenhouse_cfg = provider_cfg("greenhouse")
    email_cfg = load_json_config(os.path.join(root_dir, "email_config.json"))
    sender_cfg, sender_name = resolve_sender(user_doc, email_cfg)

    config_map = {
        "linkedin": linkedin_cfg,
        "indeed": indeed_cfg,
        "hirist": hirist_cfg,
        "naukri": naukri_cfg,
        "wellfound": wellfound_cfg,
        "greenhouse": greenhouse_cfg,
    }

    if args.role or args.location:
        config_map = {name: apply_search_override(c, args.role, args.location) for name, c in config_map.items()}
        print(f"One-run override: role='{args.role or '(saved)'}', location='{args.location or '(saved)'}'")

    all_raw_jobs = []
    jobs_by_source = []  # (provider config, jobs) so each source is filtered with its own settings

    # 3. Execute Scrapers for each provider
    for src in args.sources:
        provider = registry.get(src)
        if not provider:
            print(f"[Warning] Unknown provider: '{src}'. Available: {[p['id'] for p in registry.list_providers()]}")
            continue

        cfg = config_map.get(src.lower(), linkedin_cfg)
        if not has_search_criteria(cfg):
            print(f"\n[Skip] {provider.name}: no role configured for this user. Set it up on the Configs page.")
            continue
        print(f"\n>>> Running Scraper: {provider.name} (Role: '{cfg.get('role', 'Any')}', Loc: '{cfg.get('location', 'Any')}') <<<")
        src_id = src.lower()
        emit_pipeline_event(
            "scraping",
            "scrape_start",
            worker_id=f"scraper-{src_id}",
            provider=src_id,
            message=cfg.get("role", "Any"),
        )
        
        try:
            try:
                max_jobs = int(args.max_jobs or cfg.get("maxJobs") or args.max_jobs_per_source)
            except (TypeError, ValueError):
                max_jobs = args.max_jobs_per_source
            scraped = provider.scrape(cfg, max_jobs=max_jobs)
            print(f"Extracted {len(scraped)} raw jobs from {provider.name}.")
            emit_pipeline_event(
                "scraping",
                "scrape_done",
                worker_id=f"scraper-{src_id}",
                provider=src_id,
                count=len(scraped),
            )
            all_raw_jobs.extend(scraped)
            jobs_by_source.append((cfg, scraped))
            clear_auth_required(src.lower())  # logged in again: drop any earlier login banner
        except ScraperAuthError as auth_err:
            # Logged out: skip this provider, keep running the others, and tell the dashboard/worker
            print(f"[AUTH_REQUIRED] {auth_err.provider}: {auth_err.message}", flush=True)
            mark_auth_required(auth_err.provider, auth_err.message, user_id=user_oid)
            emit_pipeline_event(
                "scraping",
                "auth_required",
                worker_id=f"scraper-{src_id}",
                provider=auth_err.provider,
                message=auth_err.message,
            )
        except ScraperError as scrape_err:
            # The source could not be scraped at all (no browser session, empty page, unknown layout)
            print(f"[SCRAPE_ERROR] {src.lower()}: {scrape_err.message}", flush=True)
            emit_pipeline_event(
                "scraping",
                "scrape_error",
                worker_id=f"scraper-{src_id}",
                provider=src_id,
                message=scrape_err.message,
            )
        except Exception as sc_err:
            print(f"[SCRAPE_ERROR] {src.lower()}: {type(sc_err).__name__}: {sc_err}", flush=True)
            print(f"Error executing provider '{src}': {sc_err}", file=sys.stderr)
            emit_pipeline_event(
                "scraping",
                "scrape_error",
                worker_id=f"scraper-{src_id}",
                provider=src_id,
                message=f"{type(sc_err).__name__}: {sc_err}",
            )

    if not all_raw_jobs:
        print("\nNo jobs were extracted from any provider. Exiting pipeline.")
        emit_pipeline_event("complete", "finished", meta={"raw": 0, "qualified": 0, "inserted": 0})
        return

    print(f"\nTotal raw jobs extracted across all providers: {len(all_raw_jobs)}")

    # 4 & 5. Tier 1 heuristic pre-filter + Tier 2 LLM evaluation, per source with that source's config
    qualified_jobs = []
    for src_cfg, src_jobs in jobs_by_source:
        t1_passed, t1_rejected = tier1_heuristic_prefilter(src_jobs, src_cfg)
        qualified_jobs.extend(tier2_parallel_llm_filter(
            jobs=t1_passed,
            config=src_cfg,
            cv_text=cv_text,
            max_workers=args.workers
        ))

    print(f"\nFiltering complete! {len(qualified_jobs)} / {len(all_raw_jobs)} jobs qualified.")

    # 6. MongoDB Deduplication & Upsert
    newly_added_jobs = []
    existing_updated = 0

    for qj in qualified_jobs:
        qj.pop("_target", None)  # per-search settings are only used while filtering
        qj["Status"] = "Filtered"
        is_new, doc = upsert_scraped_job(qj, user_id=user_oid)
        if is_new:
            newly_added_jobs.append(qj)
        else:
            existing_updated += 1

    print(f"\n[MongoDB Sync] {len(newly_added_jobs)} new jobs inserted (deduplicated), {existing_updated} existing jobs refreshed.")
    emit_pipeline_event(
        "sync",
        "db_sync",
        worker_id="sync-coord",
        count=len(newly_added_jobs),
        meta={"inserted": len(newly_added_jobs), "updated": existing_updated},
    )

    # Sync to frontend_jobs.json for backward compatibility (a single shared file,
    # so only the primary user's jobs go there)
    frontend_jobs_file = os.path.join(root_dir, "frontend_jobs.json")
    is_primary_run = user_oid is None or user_oid == get_primary_user_id()
    if is_primary_run:
        try:
            existing_list = []
            if os.path.exists(frontend_jobs_file):
                with open(frontend_jobs_file, "r", encoding="utf-8") as f:
                    existing_list = json.load(f)

            # Merge by ReferenceURL
            merged_map = {j.get("ReferenceURL") or j.get("url") or j.get("Title"): j for j in existing_list}
            for qj in qualified_jobs:
                k = qj.get("ReferenceURL") or qj.get("url") or qj.get("Title")
                merged_map[k] = qj

            with open(frontend_jobs_file, "w", encoding="utf-8") as f:
                json.dump(list(merged_map.values()), f, indent=2, ensure_ascii=False)
            print(f"Updated {frontend_jobs_file} with latest qualified listings.")
        except Exception as fe:
            print(f"Warning: Could not write frontend_jobs.json: {fe}")

    # 7. Auto-Apply Flow (if enabled)
    if args.auto_apply:
        if not sender_cfg:
            print("\n[Auto-Apply] No email settings configured for this user; jobs are saved but no emails will be sent.")
        print(f"\n[Auto-Apply Mode ACTIVE] Proceeding with background JD parsing & email scheduling for {len(newly_added_jobs)} new jobs...")
        for job in newly_added_jobs:
            run_auto_apply_for_job(job, cv_text, sender_cfg, sender_name, root_dir, user_id=user_oid)

    print("\n" + "=" * 70)
    print("                      PIPELINE EXECUTION COMPLETE")
    print("=" * 70)
    print(f"Raw Scraped: {len(all_raw_jobs)} | Qualified: {len(qualified_jobs)} | Newly Inserted: {len(newly_added_jobs)}")
    emit_pipeline_event(
        "complete",
        "finished",
        meta={"raw": len(all_raw_jobs), "qualified": len(qualified_jobs), "inserted": len(newly_added_jobs)},
    )
    for j in qualified_jobs[:10]:
        print(f"  * {j.get('Title')} at {j.get('Company')} (Score: {j.get('Score')}%) - Status: {j.get('Status')}")
    print("=" * 70)

    if os.getenv("SKIP_PIPELINE_REPORT", "").strip() != "1":
        try:
            from reporting.notify import finalize_and_notify_run

            target_uid = user_oid or get_primary_user_id()
            db_conn = get_db()
            report_items = [
                {
                    "title": j.get("Title"),
                    "company": j.get("Company"),
                    "location": j.get("Location"),
                    "score": j.get("Score"),
                    "outcome": "inserted" if j in newly_added_jobs else "filtered",
                    "jobRef": j.get("ReferenceURL") or j.get("url"),
                }
                for j in qualified_jobs
            ]
            sources_str = ", ".join(s.upper() for s in args.sources)
            summary_line = (
                f"Sources: {sources_str} | Scraped {len(all_raw_jobs)}, "
                f"Qualified {len(qualified_jobs)}, Newly saved {len(newly_added_jobs)}"
            )
            res = finalize_and_notify_run(
                db=db_conn,
                user_id=target_uid,
                process_type="scraper",
                status="ok",
                headline=f"Portal Scrape Complete ({len(qualified_jobs)} qualified)",
                subtitle=f"Sources: {sources_str}",
                push_body=summary_line,
                kpis=[
                    {"label": "Raw Scraped", "value": len(all_raw_jobs)},
                    {"label": "AI Qualified", "value": len(qualified_jobs), "tone": "accent"},
                    {"label": "Newly Inserted", "value": len(newly_added_jobs), "tone": "ok"},
                    {"label": "Refreshed", "value": existing_updated},
                ],
                items=report_items,
                trigger="dashboard",
                duration_seconds=time.monotonic() - run_started,
                section_title="Qualified Jobs",
            )
            print(f"[Report] Dashboard hosted at: {res['urls']['best_url']}")
        except Exception as rep_err:
            print(f"[Report] Warning: could not generate/notify report: {rep_err}")


if __name__ == "__main__":
    main()
