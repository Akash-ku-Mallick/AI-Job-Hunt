# AI Job Hunt Agent

An end-to-end, multi-user AI job hunting, recruiter intelligence, outreach automation, and market sentiment platform. It combines a **Next.js 16 Dashboard & `admin.*` Operations Console**, a **Python AI/Scraping/Outreach Core**, an **Autonomous Background Worker**, an **MCP Server (`job-hunt-agent`)**, and a **MongoDB** persistence layer.

---

## Core Capabilities

1. **Multi-User Auth & Role-Based `admin.*` Console**
   - Cookie-backed JWT + refresh token authentication (`users`, `refresh_tokens`) via [`dashboard/src/app/lib/auth.ts`](dashboard/src/app/lib/auth.ts).
   - Host-based subdomain routing in [`dashboard/src/proxy.ts`](dashboard/src/proxy.ts): `admin.<domain>` (configurable via `ADMIN_SUBDOMAIN_PREFIX`) serves the dedicated Admin Console (`overview`, `users`, `behavior`, `market-sentiment`, `system`) with immutable `admin_audit_logs`.
   - Seed `admin` or `superadmin` accounts cleanly via `npm run seed:admin`.
2. **JD Analysis, CV Tailoring & Outreach (`dashboard/` + `jd_parser.py`, `jd_matcher.py`, `tailor_resume.py`, `doc_generator.py`)**
   - Analyze job postings from URLs or raw JD text, compute match score & acceptance probability, extract HR contacts, generate tailored PDF/DOCX resumes and cover letters, and draft personalized email/WhatsApp outreach.
3. **Privacy-Scoped Email Watcher & Thread Intelligence (`email_tracker.py`, `email_watcher.py`)**
   - Tracks every outbound outreach thread (`email_threads` collection) strictly by verified `Message-ID`, `In-Reply-To`, and `References` headers—never ingesting unrelated personal emails.
   - AI-scored recruiter engagement (`0-100`), SMTP/bounce diagnosis, and configurable silent-failure escalation (`EMAIL_SILENT_FAILURE_DAYS=3`, `EMAIL_WATCHER_LOOKBACK_DAYS=30`).
   - Surfaces per-thread status badges and **Reply / Follow-up / Retry** actions in `/jd-automation/history` and `/activity`, plus response/bounce analytics in `/analytics/recruiters`.
4. **Cold Outreach Campaigns & Autonomous Worker (`campaigns/`, `automation_worker.py`, `automation/`)**
   - Multi-step cold email sequences (`outreach_*` collections), IMAP sync/reconciliation, queue-driven scraping/matching/outreach daemon, and Telegram notifications.
5. **Recruiter Discovery & Verification (`hr_finder/`, `hr_pipeline.py`, `email_verifier.py`)**
   - Discovers target HR/recruiter contacts and validates deliverability via DNS MX, SMTP handshake, and catch-all checks.
6. **Product Telemetry & Macro Market Sentiment (`market_sentiment.py`, `/api/telemetry/event`)**
   - Captures first-party funnel/behavior events (`user_behavior_events`) and computes anonymized hiring-pulse snapshots (`market_sentiment_snapshots`) with $k$-anonymity suppression (`MARKET_SENTIMENT_MIN_COHORT_USERS=5`).
7. **MCP Server (`mcp_server/server.py`)**
   - Exposes `job-hunt-agent` tools (`analyze_job`, `list_jobs`, `find_recruiter`, `verify_email`, `generate_application_docs`, `log_outreach`, `check_inbox_replies`, `scrape_jobs`, `automation_*`, etc.) to AI coding agents.

---

## Repository Structure

```text
AI-Job-Hunt/
├── dashboard/                  # Next.js 16 (App Router) web app & admin.* console
│   ├── scripts/seed-admin.js   # CLI script for seeding admin/superadmin users
│   └── src/
│       ├── proxy.ts            # Subdomain routing (admin.* -> /admin/*)
│       ├── app/(dashboard)/    # User-facing dashboard routes & history/analytics
│       ├── app/admin/          # Admin Console pages (overview, users, behavior, market-sentiment, system)
│       ├── app/api/            # API routes (/auth, /jd-automation, /email, /admin, /telemetry, /system/health)
│       ├── app/lib/            # MongoDB, JWT auth, emailThreads, adminAudit, python runner
│       ├── components/         # UI components (AuthGuard, AdminShell, EmailThreadBadge, analytics)
│       └── lib/                # Aggregation pipelines for analytics & admin
├── landing/                    # Standalone public landing page
├── automation/                 # Autonomous worker modules & outreach helpers
├── campaigns/                  # Multi-step cold campaign engine & IMAP inbox sync
├── hr_finder/                  # Recruiter lookup pipeline & benchmarks
├── scraper_engine/             # Multi-portal job scrapers
├── mcp_server/                 # Model Context Protocol server (server.py)
├── tests/                      # Python unit test suite (test_email_tracker.py, test_market_sentiment.py, etc.)
├── docs/                       # Architecture, usage, and subsystem documentation
├── email_tracker.py            # Outbound/inbound thread state machine, bounce & silent-failure scoring
├── email_watcher.py            # Privacy-scoped IMAP watcher (Message-ID header matching)
├── market_sentiment.py         # Anonymized market sentiment & cohort aggregation engine
├── automation_worker.py        # Background autonomous pipeline daemon
├── jd_parser.py / jd_matcher.py / tailor_resume.py / doc_generator.py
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
- **LLMs & Research**: `GROQ_API_KEY` / `OPENAI_API_KEY` / `OLLAMA_HOST`, `TAVILY_API_KEY`
- **Storage**: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Email Tracking**: `EMAIL_SILENT_FAILURE_DAYS=3`, `EMAIL_WATCHER_LOOKBACK_DAYS=30`
- **Admin Subdomain & Sentiment**: `ADMIN_SUBDOMAIN_PREFIX=admin`, `ADMIN_ALLOW_PATH_FALLBACK=false`, `MARKET_SENTIMENT_MIN_COHORT_USERS=5`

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

### 4. Background Workers (Optional)
- **Email Inbox Watcher**: `python email_watcher.py`
- **Autonomous Worker**: `python automation_worker.py`
- **Market Sentiment Snapshot**: `python market_sentiment.py`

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

- [PROJECT_DETAILS.md](PROJECT_DETAILS.md) — Feature map, database collections, API routes, and UI specs
- [AGENT.md](AGENT.md) — Agent & developer architecture quick reference
- [docs/EMAIL_TRACKING_AND_ADMIN.md](docs/EMAIL_TRACKING_AND_ADMIN.md) — Privacy-scoped email watcher, thread scoring, `admin.*` RBAC, and market sentiment engine
- [docs/automation.md](docs/automation.md) — Autonomous worker architecture, queues, heartbeats, and locks
- [docs/campaigns.md](docs/campaigns.md) — Cold outreach campaigns and IMAP reconciliation
- [docs/hr_finder.md](docs/hr_finder.md) — Recruiter discovery and email verification pipeline
- [docs/PRODUCTION_DEPLOYMENT_ARCHITECTURE.md](docs/PRODUCTION_DEPLOYMENT_ARCHITECTURE.md) — VPS deployment strategy and remote browser architecture
- [docs/ADMIN_PANEL_MFE_MULTI_TENANT_ARCHITECTURE.md](docs/ADMIN_PANEL_MFE_MULTI_TENANT_ARCHITECTURE.md) — Long-term MFE and multi-tenant isolation blueprint
