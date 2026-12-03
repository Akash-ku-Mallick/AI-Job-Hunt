# AGENT.md

Reference map of the repository for coding agents and engineers.

## 1. High-Level Architecture

The **AI Job Hunt Platform** runs as three coordinated layers backed by **MongoDB**:
1. **Web Application & Admin Console (`dashboard/`)** — Next.js 16 (App Router) serving:
   - Authenticated candidate workspace (`/`, `/jd-automation`, `/activity`, `/analytics/recruiters`, `/campaigns`, `/automation`, etc.)
   - Role-gated Operations & Market Sentiment Console on the `admin.*` subdomain (`dashboard/src/proxy.ts` rewrites `admin.*` -> `/admin/*`).
   - Standalone public landing app in `landing/`.
2. **Python AI, Scraping & Outreach Core (Root + Packages)** — Invoked from Next.js API routes (`dashboard/src/app/lib/python.ts`), background workers, or the MCP server:
   - **JD & Resume Pipeline**: `jd_parser.py`, `jd_matcher.py`, `tailor_resume.py`, `doc_generator.py`, `extract_profile.py`, `resume_context.py`, `groq_client.py`, `cloudinary_utils.py`.
   - **Recruiter Discovery & Verification**: `hr_finder/`, `hr_pipeline.py`, `email_verifier.py`, `tavily_search.py`.
   - **Scraping & Portal Automation**: `scraper_engine/`, `scraper_pipeline.py`, `authenticated_scraper.py`, `portals_parser.py`, `portal_signup_bot.py`.
   - **Email Thread Tracking & Watcher**: `email_tracker.py` (state machine, AI `0-100` scoring, bounce & silent-failure logic using `EMAIL_SILENT_FAILURE_DAYS`) + `email_watcher.py` (privacy-scoped IMAP sync via `Message-ID` / `In-Reply-To` / `References`).
   - **Cold Campaigns & Autonomous Worker**: `campaigns/` (`engine.py`, `inbox.py`, etc.) + `automation_worker.py` + `automation/` (`outreach.py`, etc.).
   - **Market Sentiment Engine**: `market_sentiment.py` (macro hiring analytics with $k$-anonymity threshold `MARKET_SENTIMENT_MIN_COHORT_USERS`).
3. **MCP Server (`mcp_server/server.py`)** — Exposes `job-hunt-agent` tools (`analyze_job`, `list_jobs`, `find_recruiter`, `find_hr_contacts`, `recruiter_search_status`, `verify_email`, `generate_application_docs`, `log_outreach`, `check_inbox_replies`, `get_profile_summary`, `scrape_jobs`, `scrape_status`, `stop_scrape`, `get_search_config`, `update_search_config`, and automation queue/run tools).

## 2. Primary MongoDB Collections

- `users`, `refresh_tokens`: Multi-user accounts (`role`: `user` | `admin` | `superadmin`, `status`), per-user `emailConfig`, profile preferences, and JWT refresh sessions.
- `jobs`, `hr_contacts`: Scraped/parsed job postings, match scores, tailored resume/cover-letter links, outreach history, and verified HR contacts.
- `email_threads`: Outbound outreach `Message-ID` threads, reply/bounce outcomes, silent-failure timestamps, and AI thread engagement scores (`0-100`).
- `outreach_*`: Cold campaign definitions, sequences, enrollments, and message logs (`campaigns/`).
- `automation_settings`, `automation_queue`, `automation_commands`, `automation_runs`, `automation_heartbeat`: Autonomous worker state and controls.
- `user_behavior_events`, `admin_audit_logs`, `market_sentiment_snapshots`: Product analytics telemetry, immutable admin audit trail, and anonymized macro hiring snapshots.

## 3. Operational Commands

- **Dashboard dev**: `cd dashboard && npm.cmd run dev` (Admin Console at `http://admin.localhost:3000`)
- **Seed admin/superadmin**: `cd dashboard && npm.cmd run seed:admin -- --email <email> --password "<pw>" [--role superadmin]`
- **Python unit tests**: `python -m unittest discover -s tests`
- **Dashboard typecheck & build**: `cd dashboard && npx tsc --noEmit && npm.cmd run build`

## 4. Coding & Safety Conventions

- Always enforce multi-user data isolation (`userId` scoping) on candidate APIs and `requireAdmin()` + `admin_audit_logs` on `/api/admin/*`.
- **Dashboard Client API Rule (Strict)**: Never call raw `fetch()` from dashboard client components, pages, or contexts. All client-to-API requests MUST go through RTK Query endpoints injected into `dashboard/src/lib/store/api/baseApi.ts` (or `authorizedStreamPost()` in `dashboard/src/lib/store/api/streamClient.ts` for incremental `ReadableStream` NDJSON responses) so `Authorization: Bearer <token>`, automatic `401` refresh via `/api/auth/refresh`, and cache-tag invalidation apply uniformly. Enforced by ESLint `no-restricted-globals` in `dashboard/eslint.config.mjs`.
- Never ingest unrelated emails in `email_watcher.py`—only track threads matching known `email_threads` `Message-ID`s or bounce targets.
- Never commit `.env`, `.pipeline_auth.json`, credentials, or generated lock/log runtime files.
