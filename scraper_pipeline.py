import os
import json
import sys
import time
import argparse
import subprocess
from datetime import datetime
from pypdf import PdfReader
from scraper_engine import registry, tier1_heuristic_prefilter, tier2_parallel_llm_filter
from mongo_client import upsert_scraped_job, update_job_status, record_sent_email, get_db, get_user_search_config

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

def run_auto_apply_for_job(job: dict, cv_text: str, email_config: dict, root_dir: str):
    title = job.get("Title", "")
    company = job.get("Company", "")
    ref_url = job.get("ReferenceURL", "")
    
    print(f"\n[Auto-Apply Engine] Processing newly scraped job: '{title}' at {company}...")
    try:
        # Run jd_parser.py in fast / deep mode
        venv_py_win = os.path.join(root_dir, 'venv', 'Scripts', 'python.exe')
        python_cmd = venv_py_win if os.path.exists(venv_py_win) else sys.executable
        
        args = [python_cmd, os.path.join(root_dir, 'jd_parser.py')]
        if ref_url:
            args.extend(['--url', ref_url])
        else:
            args.extend(['--text', job.get("Description", "")])
            
        parser_proc = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", cwd=root_dir)
        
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
            except Exception:
                pass
                
        if not contact_email:
            contact_email = job.get("ContactEmail", "")
            
        if contact_email and email_config and email_config.get("testPassed"):
            print(f"  -> Contact email resolved: {contact_email}. Sending outreach email...")
            import smtplib
            from email.message import EmailMessage
            
            msg = EmailMessage()
            msg['Subject'] = f"Application for {title} - Akash Kumar Mallick"
            msg['From'] = f"Akash Kumar Mallick <{email_config['email']}>"
            msg['To'] = contact_email
            
            body = f"Dear {company} Hiring Team,\n\nI am writing to express my strong interest in the {title} role at {company}. My technical expertise aligns closely with your engineering requirements.\n\nBest regards,\nAkash Kumar Mallick"
            msg.set_content(body)
            
            port = int(email_config.get('port', 587))
            server = smtplib.SMTP_SSL(email_config['host'], port) if port == 465 else smtplib.SMTP(email_config['host'], port)
            if port != 465:
                server.starttls()
            server.login(email_config['email'], email_config['password'])
            server.send_message(msg)
            server.quit()
            
            update_job_status(ref_url, "Auto-Applied", extra_data={"ContactEmail": contact_email, "autoApplied": True})
            record_sent_email(ref_url, contact_email)
            print(f"  -> [SUCCESS] Auto-Apply email sent to {contact_email}!")
        else:
            status_label = "Enriched (No Email)" if not contact_email else "Pending Outreach"
            update_job_status(ref_url, status_label, extra_data={"ContactEmail": contact_email})
            print(f"  -> {status_label}. Saved to database.")
            
    except Exception as err:
        print(f"  -> Auto-Apply failed for '{title}': {err}")
        update_job_status(ref_url, "Failed", error=str(err))


def main():
    sys.stdout.reconfigure(line_buffering=True)
    parser = argparse.ArgumentParser(description="Pluggable AI Scraper & 2-Tier Filtering Pipeline")
    parser.add_argument("--sources", nargs="+", default=["linkedin"], help="Scraper providers to execute (e.g. linkedin, indeed)")
    parser.add_argument("--auto-apply", action="store_true", help="Automatically trigger JD parsing and email dispatch for qualified jobs")
    parser.add_argument("--workers", type=int, default=4, help="Parallel workers for fast LLM filtering")
    parser.add_argument("--max-jobs-per-source", type=int, default=25, help="Max raw jobs to scrape per provider")
    args = parser.parse_args()

    root_dir = os.path.dirname(os.path.abspath(__file__))
    print("=" * 70)
    print("   AI JOB HUNT: PLUGGABLE SCRAPER & 2-TIER FILTERING PIPELINE")
    print("=" * 70)
    print(f"Target Sources: {args.sources} | Auto-Apply: {args.auto_apply} | Workers: {args.workers}")

    # 1. Load CV text
    cv_text = extract_pdf_text(os.path.join(root_dir, "my_resume.pdf"))
    if cv_text:
        print(f"Loaded Master CV ({len(cv_text)} characters).")

    # 2. Load configurations from MongoDB (user_search_configs)
    user_search_config = get_user_search_config()
    providers_cfg = user_search_config.get("providers", {})

    linkedin_cfg = providers_cfg.get("linkedin") or load_json_config(os.path.join(root_dir, "linkedin_config.json"))
    indeed_cfg = providers_cfg.get("indeed") or load_json_config(os.path.join(root_dir, "indeed_config.json"))
    hirist_cfg = providers_cfg.get("hirist") or load_json_config(os.path.join(root_dir, "hirist_config.json"))
    naukri_cfg = providers_cfg.get("naukri") or load_json_config(os.path.join(root_dir, "naukri_config.json"))
    email_cfg = load_json_config(os.path.join(root_dir, "email_config.json"))

    config_map = {
        "linkedin": linkedin_cfg,
        "indeed": indeed_cfg,
        "hirist": hirist_cfg,
        "naukri": naukri_cfg
    }

    all_raw_jobs = []

    # 3. Execute Scrapers for each provider
    for src in args.sources:
        provider = registry.get(src)
        if not provider:
            print(f"[Warning] Unknown provider: '{src}'. Available: {[p['id'] for p in registry.list_providers()]}")
            continue

        cfg = config_map.get(src.lower(), linkedin_cfg)
        print(f"\n>>> Running Scraper: {provider.name} (Role: '{cfg.get('role', 'Any')}', Loc: '{cfg.get('location', 'Any')}') <<<")
        
        try:
            try:
                max_jobs = int(cfg.get("maxJobs") or args.max_jobs_per_source)
            except (TypeError, ValueError):
                max_jobs = args.max_jobs_per_source
            scraped = provider.scrape(cfg, max_jobs=max_jobs)
            print(f"Extracted {len(scraped)} raw jobs from {provider.name}.")
            all_raw_jobs.extend(scraped)
        except Exception as sc_err:
            print(f"Error executing provider '{src}': {sc_err}", file=sys.stderr)

    if not all_raw_jobs:
        print("\nNo jobs were extracted from any provider. Exiting pipeline.")
        return

    print(f"\nTotal raw jobs extracted across all providers: {len(all_raw_jobs)}")

    # 4. Tier 1: Instant 0-Cost Heuristic Pre-Filter
    primary_cfg = linkedin_cfg if "linkedin" in args.sources else (naukri_cfg if "naukri" in args.sources else (hirist_cfg if "hirist" in args.sources else indeed_cfg))
    t1_passed, t1_rejected = tier1_heuristic_prefilter(all_raw_jobs, primary_cfg)

    # 5. Tier 2: Parallel Fast-LLM Evaluation
    qualified_jobs = tier2_parallel_llm_filter(
        jobs=t1_passed,
        config=primary_cfg,
        cv_text=cv_text,
        max_workers=args.workers
    )

    print(f"\nFiltering complete! {len(qualified_jobs)} / {len(all_raw_jobs)} jobs qualified.")

    # 6. MongoDB Deduplication & Upsert
    newly_added_jobs = []
    existing_updated = 0

    for qj in qualified_jobs:
        qj["Status"] = "Filtered"
        is_new, doc = upsert_scraped_job(qj)
        if is_new:
            newly_added_jobs.append(qj)
        else:
            existing_updated += 1

    print(f"\n[MongoDB Sync] {len(newly_added_jobs)} new jobs inserted (deduplicated), {existing_updated} existing jobs refreshed.")

    # Sync to frontend_jobs.json for backward compatibility
    frontend_jobs_file = os.path.join(root_dir, "frontend_jobs.json")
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
        print(f"\n[Auto-Apply Mode ACTIVE] Proceeding with background JD parsing & email scheduling for {len(newly_added_jobs)} new jobs...")
        for job in newly_added_jobs:
            run_auto_apply_for_job(job, cv_text, email_cfg, root_dir)

    print("\n" + "=" * 70)
    print("                      PIPELINE EXECUTION COMPLETE")
    print("=" * 70)
    print(f"Raw Scraped: {len(all_raw_jobs)} | Qualified: {len(qualified_jobs)} | Newly Inserted: {len(newly_added_jobs)}")
    for j in qualified_jobs[:10]:
        print(f"  * {j.get('Title')} at {j.get('Company')} (Score: {j.get('Score')}%) - Status: {j.get('Status')}")
    print("=" * 70)

if __name__ == "__main__":
    main()
