# AI Job Hunt Agent

An intelligent, full-stack automation agent designed to streamline tech job hunting: parsing and evaluating job descriptions against candidate resumes, discovering and verifying recruiter contacts, generating tailored resumes & cover letters, and orchestrating cold outreach tracking.

---

## Capabilities & Architecture

1. **Dashboard UI**: Next.js 16 (App Router), React 19, Redux Toolkit Query, Tailwind CSS. Located in `dashboard/`.
2. **Backend Automation Core**: Python scripts (`jd_parser.py`, `mongo_client.py`, `hr_pipeline.py`, `authenticated_scraper.py`, `doc_generator.py`, `email_watcher.py`).
3. **Database Layer**: MongoDB Atlas & local MongoDB collections (`jobs`, `hr_contacts`, `activity_logs`) with local fallback to `frontend_jobs.json`.
4. **Model Context Protocol (MCP) Server**: Exposes complete automation as structured tools for Antigravity v2, Claude, and Codex in `mcp_server/server.py`.

---

## MCP Server Tools (`mcp_server/`)

- `analyze_job`: Evaluates CV match score (0-100), extracts recruiter details, researches company, and generates outreach drafts.
- `list_jobs`: Queries stored jobs with filters (status, score, company).
- `find_hr_contacts`: Looks up hiring managers and creates email permutations.
- `verify_email_contact`: Performs DNS MX & SMTP deliverability checks.
- `generate_application_docs`: Generates customized DOCX/PDF resume & cover letter.
- `log_outreach`: Records sent outreach and prevents duplicate messaging.
- `check_inbox_replies`: Checks IMAP for recruiter replies.
- `get_profile_summary`: Retrieves candidate config and master resume info.
