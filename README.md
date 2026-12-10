# AI Job Hunt Agent

An end-to-end, multi-user AI job hunting, recruiter intelligence, outreach automation, and market sentiment platform. It combines a **Next.js 16 Dashboard & `admin.*` Operations Console**, a **Python AI/Scraping/Outreach Core**, an **Autonomous Background Worker**, an **MCP Server (`job-hunt-agent`)**, and a **MongoDB** persistence layer.

---

## Core Capabilities

1. **Multi-User Auth & Role-Based `admin.*` Console**
   - Cookie-backed JWT + refresh token authentication (`users`, `refresh_tokens`) via [`dashboard/src/app/lib/auth.ts`](dashboard/src/app/lib/auth.ts).
   - Host-based subdomain routing in [`dashboard/src/proxy.ts`](dashboard/src/proxy.ts): `admin.<domain>` (configurable via `ADMIN_SUBDOMAIN_PREFIX`) serves the dedicated Admin Console (`overview`, `users`, `behavior`, `market-sentiment`, `system`) with immutable `admin_audit_logs`.
   - Seed `admin` or `superadmin` accounts cleanly via `npm run seed:admin`.
2. **JD Analysis, CV Tailoring & Outreach (`dashboard/` + `jd_parser.py`, `jd_matcher.py`, `tailor_resume.py`, `doc_generator.py`)**
   - Analyze job postings from URLs or raw JD text, compute match score & acceptance probability, extract HR contacts, generate tailored PDF/DOCX resumes and cover letters, and draft personalized email/WhatsApp outreach with multi-variant subject line selection.
3. **Global AI Engine Queue & Multi-Provider Routing (`groq_client.py`, `/api/system/ai-models`, `/api/profile/ai-preferences`)**
   - Unified fallback priority queue (up to 10 models) across **Groq**, **OpenRouter**, and **Local Ollama** managed once from the dashboard sidebar with confirmation-guarded saves.
   - MongoDB-backed model catalog (`ai_models`) with free-model indicators, automatic 429 rate-limit failover, live OpenRouter remaining credits lookup, and 30-day per-user token/spend telemetry (`ai_usage_logs`).
4. **Privacy-Scoped Email Watcher & Thread Intelligence (`email_tracker.py`, `email_watcher.py`)**
   - Tracks every outbound outreach thread (`email_threads` collection) strictly by verified `Message-ID`, `In-Reply-To`, and `References` headers—never ingesting unrelated personal emails.
   - AI-scored recruiter engagement (`0-100`), SMTP/bounce diagnosis, and configurable silent-failure escalation (`EMAIL_SILENT_FAILURE_DAYS=3`, `EMAIL_WATCHER_LOOKBACK_DAYS=30`).
   - Surfaces per-thread status badges and **Reply / Follow-up / Retry** actions in `/jd-automation/history` and `/activity`, plus response/bounce analytics in `/analytics/recruiters`.
5. **Cold Outreach Campaigns, LinkedIn Intent Prospects & Autonomous Worker (`campaigns/`, `automation_worker.py`, `automation/`)**
   - Multi-step cold email sequences (`outreach_*` collections), intent-based LinkedIn prospect scraper & SmartLists (`/hr-pipeline/outreach/prospects`), IMAP sync/reconciliation, standalone campaign scheduler worker, live 2D Smallville campus pipeline visualizer, and queue-driven autonomous daemon.
6. **Multi-Portal Job Scrapers, Tabbed Profile & Agencies Pipeline (`scraper_engine/`, `/agencies`, `/configs`, `/profile`)**
   - Pluggable scrapers for LinkedIn, Indeed (multi-country), Hirist, Naukri, Wellfound (GraphQL), and MyGreenhouse, plus a dedicated Recruitment Agencies discovery and outreach workspace (`/agencies`).
   - Lazy-loaded tabbed `/configs` (`Sources`, `AI & Pipeline`, `Reports & Alerts`, `Outreach`) and `/profile` workspaces (with confirmation-guarded account access revocation or full deletion).
7. **HTML Run Reports, Cloudflare Quick Tunnel & Push Notifications (`reporting/`, `templates/run_report.html`)**
   - Generates self-contained static HTML dashboards in gitignored `reports/` after Automation, Scraper, or Campaign runs complete.
   - Serves reports via a hardened `127.0.0.1` static host (`REPORT_SERVER_PORT=8787`) and on-demand `cloudflared` Quick Tunnel with token-gated index links, Telegram inline links, and Firebase Cloud Messaging (FCM HTTP v1) desktop/mobile Web Push notifications.
8. **Recruiter Discovery & Verification (`hr_finder/`, `hr_pipeline.py`, `email_verifier.py`)**
   - Discovers target HR/recruiter contacts and validates deliverability via DNS MX, SMTP handshake, and catch-all checks.
9. **Product Telemetry & Macro Market Sentiment (`market_sentiment.py`, `/api/telemetry/event`)**
   - Captures first-party funnel/behavior events (`user_behavior_events`) and computes anonymized hiring-pulse snapshots (`market_sentiment_snapshots`) with $k$-anonymity suppression (`MARKET_SENTIMENT_MIN_COHORT_USERS=5`).
10. **MCP Server (`mcp_server/server.py`)**
   - Exposes `job-hunt-agent` tools (`analyze_job`, `list_jobs`, `find_recruiter`, `verify_email`, `generate_application_docs`, `log_outreach`, `check_inbox_replies`, `scrape_jobs`, `automation_*`, etc.) to AI coding agents.

---

## Repository Structure

```text
AI-Job-Hunt/
├── dashboard/                  # Next.js 16 (App Router) web app & admin.* console
│   ├── public/                 # Static assets & firebase-messaging-sw.js service worker
│   ├── scripts/seed-admin.js   # CLI script for seeding admin/superadmin users
│   └── src/
│       ├── proxy.ts            # Subdomain routing (admin.* -> /admin/*)
│       ├── app/(dashboard)/    # User-facing dashboard routes (jobs, agencies, configs, analytics)
│       ├── app/admin/          # Admin Console pages (overview, users, behavior, market-sentiment, system)
│       ├── app/api/            # API routes (/auth, /jd-automation, /notifications, /agencies, /system/ai-models, /profile/ai-preferences, /admin)
│       ├── app/lib/            # MongoDB, JWT auth, emailThreads, aiModels catalog, adminAudit, python runner
│       ├── components/         # Ink UI modules, SidebarAiEngine, ProfileWorkspace, ConfigsWorkspace, AdminShell
│       └── lib/                # RTK Query slices, FCM config helpers, analytics pipelines
├── landing/                    # Standalone public landing page
├── automation/                 # Autonomous worker modules, Telegram bot & outreach helpers
├── campaigns/                  # Multi-step cold campaign engine & IMAP inbox sync
├── hr_finder/                  # Recruiter lookup pipeline & benchmarks
├── reporting/                  # HTML report generator, local static host, Quick Tunnel & FCM client
├── templates/                  # Static HTML dashboard templates (run_report.html)
├── reports/                    # Gitignored directory for generated HTML run reports
├── scraper_engine/             # Multi-portal job scrapers (LinkedIn, Indeed, Hirist, Naukri, Wellfound, Greenhouse)
├── mcp_server/                 # Model Context Protocol server (server.py)
├── tests/                      # Python unit test suite (test_reporting.py, test_email_tracker.py, etc.)
├── docs/                       # Architecture, usage, and subsystem documentation
├── email_tracker.py            # Outbound/inbound thread state machine, bounce & silent-failure scoring
├── email_watcher.py            # Privacy-scoped IMAP watcher (Message-ID header matching)
├── market_sentiment.py         # Anonymized market sentiment & cohort aggregation engine
├── automation_worker.py        # Background autonomous pipeline daemon
├── jd_parser.py / jd_matcher.py / tailor_resume.py / doc_generator.py
├── groq_client.py              # Unified multi-provider AI client (Groq, OpenRouter, Ollama + failover)
├── mongo_client.py             # Shared PyMongo database helpers
├── .env.example                # Environment template
├── init.ps1 / dev.ps1          # Windows initialization & local dev startup scripts
└── requirements.txt            # Python dependencies
```

---

## Quick Start

### 1. Environment Configuration
Copy `.env.example` to `.env` in the repository root and configure:
- **Database & Auth**: `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`
- **LLMs & Research**: `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `AI_PROVIDER` (`auto` / `groq` / `openrouter` / `ollama`), `OLLAMA_HOST` / `OLLAMA_MODEL`, `TAVILY_API_KEY`
- **Storage**: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Email Tracking**: `EMAIL_SILENT_FAILURE_DAYS=3`, `EMAIL_WATCHER_LOOKBACK_DAYS=30`
- **Admin Subdomain & Sentiment**: `ADMIN_SUBDOMAIN_PREFIX=admin`, `ADMIN_ALLOW_PATH_FALLBACK=false`, `MARKET_SENTIMENT_MIN_COHORT_USERS=5`
- **Run Reports, Quick Tunnel & FCM Push**: `REPORT_SERVER_PORT=8787`, `REPORTS_RETENTION_DAYS=14`, `FIREBASE_SERVICE_ACCOUNT_FILE`, `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_*`, `FIREBASE_VAPID_KEY` (plus `cloudflared` installed for Mode 1 Quick Tunnels)

### 2. Python Setup
```bash
python -m venv venv
# Windows: .\venv\Scripts\Activate.ps1
# Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
```

### 3. Dashboard Setup & Admin Seeding
```bash
cd dashboard
npm.cmd install

# Seed an initial admin or superadmin account
npm.cmd run seed:admin -- --email admin@example.com --password "YourStrongPassword1!"
# Optional: --role superadmin (or configure ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD / ADMIN_SEED_ROLE in .env)

npm.cmd run dev
```

*Local subdomain testing*: Open `http://admin.localhost:3000` for the Admin Console (or set `ADMIN_ALLOW_PATH_FALLBACK=true` in local dev only if your host blocks `.localhost` subdomains).

### 4. Background Workers & Run Reporting (Optional)
- **Email Inbox Watcher**: `python email_watcher.py`
- **Autonomous Worker**: `python automation_worker.py`
- **Market Sentiment Snapshot**: `python market_sentiment.py`
- **HTML Report & Push Smoke Test**: `python -m reporting.cli_test` (generates a sample report, ensures Quick Tunnel if active, and dispatches Telegram / FCM alerts)

### 5. Verification & Tests
```bash
# Python unit tests
python -m unittest discover -s tests

# Dashboard TypeScript check & production build
cd dashboard
npx tsc --noEmit
npm.cmd run build
```

---

## Documentation Index

- [LICENSE](LICENSE) — Source-available personal non-commercial use license
- [NOTICE](NOTICE) — Copyright and mandatory attribution notice
- [docs/PRE_PUBLIC_CHECKLIST.md](docs/PRE_PUBLIC_CHECKLIST.md) — Personal data sanitization and pre-public repository checklist
- [CHANGELOG.md](CHANGELOG.md) — Release notes and version history
- [PROJECT_DETAILS.md](PROJECT_DETAILS.md) — Feature map, database collections, API routes, and UI specs
- [AGENT.md](AGENT.md) — Agent & developer architecture quick reference
- [docs/EMAIL_TRACKING_AND_ADMIN.md](docs/EMAIL_TRACKING_AND_ADMIN.md) — Privacy-scoped email watcher, thread scoring, `admin.*` RBAC, and market sentiment engine
- [docs/automation.md](docs/automation.md) — Autonomous worker architecture, queues, heartbeats, and locks
- [docs/campaigns.md](docs/campaigns.md) — Cold outreach campaigns and IMAP reconciliation
- [docs/hr_finder.md](docs/hr_finder.md) — Recruiter discovery and email verification pipeline
- [docs/PRODUCTION_DEPLOYMENT_ARCHITECTURE.md](docs/PRODUCTION_DEPLOYMENT_ARCHITECTURE.md) — VPS deployment strategy and remote browser architecture
- [docs/ADMIN_PANEL_MFE_MULTI_TENANT_ARCHITECTURE.md](docs/ADMIN_PANEL_MFE_MULTI_TENANT_ARCHITECTURE.md) — Long-term MFE and multi-tenant isolation blueprint

---

## License & Attribution

**Copyright © 2026 Akash Kumar Mallick. All Rights Reserved.**

This repository is published as **Source-Available (Personal Non-Commercial Use Only)**:
- Individuals may view, clone, build, and run this software locally solely for personal job-search use.
- **No commercial use, hosted SaaS deployment, resale, rebranding, or claiming authorship** is permitted without prior written permission from the Author.
- Every copy, fork, demo, or reference must retain the root [LICENSE](LICENSE), [NOTICE](NOTICE), and existing source copyright headers intact.

For commercial or white-label licensing inquiries, contact `akashkumarmallick@outlook.com`.
