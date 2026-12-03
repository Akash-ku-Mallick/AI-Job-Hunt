# Project Details & Architecture Specification

This document tracks the implemented system capabilities, MongoDB collections, API surfaces, and UI workflows across the AI Job Hunt platform.

---

## 1. Multi-User Authentication, RBAC & `admin.*` Subdomain

### Subdomain & Request Routing
- Handled at the Next.js proxy boundary in [`dashboard/src/proxy.ts`](dashboard/src/proxy.ts).
- Requests matching `ADMIN_SUBDOMAIN_PREFIX` (default `admin`, e.g. `admin.localhost:3000` or `admin.yourdomain.com`) rewrite paths internally to `/admin/*` (except shared `/api/*` and Next internals).
- Direct `/admin/*` access on the main app host returns `404` unless `ADMIN_ALLOW_PATH_FALLBACK=true` is explicitly enabled for local environments without wildcard/subdomain DNS.

### Roles, Tokens & Seeding
- Implemented in [`dashboard/src/app/lib/auth.ts`](dashboard/src/app/lib/auth.ts) and [`dashboard/src/app/lib/models.ts`](dashboard/src/app/lib/models.ts):
  - Roles: `user`, `admin`, `superadmin` (stored on the `users` collection along with `status`: `active` | `suspended` | `deleted`, `onboardingCompleted`, `lastLoginAt`, `lastActiveAt`).
  - Access + refresh JWT lifecycle (`JWT_SECRET`, `JWT_REFRESH_SECRET`) persisted in `refresh_tokens`.
  - Server-side `requireAdmin()` enforces active admin/superadmin session verification on all `/api/admin/*` endpoints.
  - Admin mutations are recorded to `admin_audit_logs` via [`dashboard/src/app/lib/adminAudit.ts`](dashboard/src/app/lib/adminAudit.ts).
- **Admin CLI Seeder**: [`dashboard/scripts/seed-admin.js`](dashboard/scripts/seed-admin.js) (`npm run seed:admin`) creates or promotes an `admin` or `superadmin` user from CLI flags (`--email`, `--password`, `--name`, `--role`) or `ADMIN_SEED_*` environment variables.

---

## 2. JD Automation, Resume Tailoring & Outreach (`jobs` & `hr_contacts`)

### Core Data Models
- **`jobs` collection**: Stores scraped or JD-analyzed postings per `userId`, match analysis (`matchScore`, `acceptanceChance`, `prepTopics`, `companyResearch`), tailored document URLs (`tailoredCvUrl`, `coverLetterUrl`), recruiter metadata, and `outreachHistory`.
- **`hr_contacts` collection**: Stores discovered HR/recruiter contacts, verification status (`valid`, `catch_all`, `invalid`), company linkage, and contact history.

### JD Automation Endpoints & UI
- `POST /api/jd-automation`: Scrapes a job URL or parses pasted JD text, evaluates CV match, researches the company, discovers recruiter emails, generates tailored PDF/DOCX artifacts, and generates email + WhatsApp drafts.
- `GET / POST /api/email`: Sends SMTP outreach or processes email actions (`email_tracker.py` + `emailConfig`) and logs thread metadata.
- `POST /api/outreach/phone`: Logs WhatsApp/call outreach events.
- UI routes under `dashboard/src/app/(dashboard)/jd-automation/`:
  - Single & batch JD processing workspace
  - History list (`JdHistoryTab.tsx`) and detailed view (`/jd-automation/history/[id]`) with live email thread badges and action CTAs.

---

## 3. Privacy-Scoped Email Watcher & Thread Tracking

Implemented in [`email_tracker.py`](email_tracker.py), [`email_watcher.py`](email_watcher.py), [`automation/outreach.py`](automation/outreach.py), [`campaigns/engine.py`](campaigns/engine.py), [`campaigns/inbox.py`](campaigns/inbox.py), and [`dashboard/src/app/lib/emailThreads.ts`](dashboard/src/app/lib/emailThreads.ts).

### Privacy Scope & Header Matching
- `email_watcher.py` inspects the candidate's IMAP inbox **strictly** for messages matching tracked outbound `Message-ID`s via `In-Reply-To` and `References` headers (plus RFC 3464 DSN bounce reports referencing tracked recipients/IDs), bounded by `EMAIL_WATCHER_LOOKBACK_DAYS` (default `30`).
- Non-matching personal emails are ignored and never written to MongoDB.

### `email_threads` Schema & Lifecycle
- Tracks each outbound outreach thread with:
  - `userId`, `jobId`, `source` (`jd_automation`, `campaign`, `automation`)
  - `recipientEmail`, `recipientName`, `company`, `role`
  - `rootMessageId`, `latestMessageId`, `inReplyTo`, `references`
  - `status` & `outcome` (`sent`, `replied`, `bounced`, `silent_failure`, `follow_up_sent`)
  - `aiScore` (`0-100` engagement/sentiment score) & AI summary/bounce reason
  - `silentAfterAt` computed from `EMAIL_SILENT_FAILURE_DAYS` (default `3` days; configurable via `.env`)
- Verified via `tests/test_email_tracker.py`.

### Thread APIs & UI Surfaces
- `GET / POST /api/email/threads`: Queries per-user thread states, fetches silent/bounced/replied counts, and dispatches **Reply**, **Follow-up**, or **Retry** actions.
- `POST /api/email/test-inbound`: Validates IMAP connectivity and scoped thread matching.
- **Dashboard Surfaces**:
  - `EmailThreadBadge.tsx` and `EmailThreadActionModal.tsx` embedded in `/jd-automation/history`, `/jd-automation/history/[id]`, and `/activity`.
  - `/analytics/recruiters` (`RecruiterIntelligence.tsx` + `dashboard/src/lib/analytics/aggregations.ts`) computes real response rates, bounce rates, and silent-failure rates per recruiter/company alongside job funnel metrics.

---

## 4. Telemetry, Admin Console & Market Sentiment Engine

### First-Party Product Telemetry
- `BehaviorTracker.tsx` records anonymized-or-user-scoped interaction events to `POST /api/telemetry/event`, persisted in `user_behavior_events`.

### Admin APIs & Console (`/admin/*`)
Served under `admin.*` via `AdminShell.tsx`:
- `/admin` (`GET /api/admin/overview`): Platform-wide user counts, active usage, job/outreach throughput, and audit feed.
- `/admin/users` & `/admin/users/[id]` (`GET / PATCH /api/admin/users`, `/api/admin/users/[id]`): Search, inspect activity, suspend/activate accounts, or adjust quotas/roles (backed by `admin_audit_logs`).
- `/admin/behavior` (`GET /api/admin/behavior`): Funnel drop-off, feature adoption, and interaction trends from `user_behavior_events` and [`dashboard/src/lib/admin/aggregations.ts`](dashboard/src/lib/admin/aggregations.ts).
- `/admin/market-sentiment` (`GET / POST /api/admin/market-sentiment`): Computes & displays macro hiring sentiment via [`market_sentiment.py`](market_sentiment.py) stored in `market_sentiment_snapshots`.
- `/admin/system` (`GET /api/admin/system`): System diagnostics, worker status, and runtime telemetry.

### Privacy Guardrails in Market Sentiment
- `market_sentiment.py` enforces $k$-anonymity via `MARKET_SENTIMENT_MIN_COHORT_USERS` (default `5`): segments (role family, geography, portal, experience band) with fewer than $k$ distinct active users suppress granular breakdown metrics to prevent individual user re-identification.
- Verified via `tests/test_market_sentiment.py`.

---

## 5. Additional Subsystems

- **Autonomous Worker & Telegram Control**: `automation_worker.py`, `automation/` — detailed in [docs/automation.md](docs/automation.md).
- **Cold Campaigns**: `campaigns/` — detailed in [docs/campaigns.md](docs/campaigns.md).
- **System Health Check**: `GET /api/system/health` checks MongoDB, Python venv, Cloudinary, AI inference, Email config, `browser-act`, Resume, and JWT auth secrets with 60s caching.
