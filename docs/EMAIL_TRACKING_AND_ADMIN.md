# Email Tracking & Admin Market Sentiment Subsystem Guide

This document details the two subsystems introduced across the email intelligence and `admin.*` operations layers.

---

## 1. Privacy-Scoped Email Watcher & Thread Tracking

### Architecture
- **Python Engine**: [`email_tracker.py`](../email_tracker.py), [`email_watcher.py`](../email_watcher.py), plus emitters in [`automation/outreach.py`](../automation/outreach.py), [`campaigns/engine.py`](../campaigns/engine.py), and [`campaigns/inbox.py`](../campaigns/inbox.py).
- **Dashboard Integration**: [`dashboard/src/app/lib/emailThreads.ts`](../dashboard/src/app/lib/emailThreads.ts), [`/api/email/route.ts`](../dashboard/src/app/api/email/route.ts), [`/api/email/threads/route.ts`](../dashboard/src/app/api/email/threads/route.ts), and [`/api/email/test-inbound/route.ts`](../dashboard/src/app/api/email/test-inbound/route.ts).
- **Tests**: `tests/test_email_tracker.py`.

### Privacy Guarantees
- `email_watcher.py` never scans or persists general personal emails.
- Only messages whose `In-Reply-To` or `References` headers match a stored outbound `Message-ID` in MongoDB (`email_threads`), or standardized DSN bounce reports referencing a tracked recipient/message, are processed.
- Scanning window is bounded by `EMAIL_WATCHER_LOOKBACK_DAYS` (default `30`).

### Silent Failure & AI Scoring
- When an outbound thread receives no reply or bounce before `EMAIL_SILENT_FAILURE_DAYS` (default `3` days; configured in `.env`), it transitions to a silent-failure alert state so candidates can act immediately.
- Replies and bounces are classified and scored (`0-100` engagement score + categorized outcome) to drive:
  - Per-thread badges (`EmailThreadBadge.tsx`) and Reply / Follow-up / Retry actions (`EmailThreadActionModal.tsx`) in `/jd-automation/history`, `/jd-automation/history/[id]`, and `/activity`.
  - Real recruiter response, bounce, and silent-failure metrics on `/analytics/recruiters`.

---

## 2. `admin.*` Subdomain Console, RBAC & Market Sentiment

### Subdomain & Role Model
- **Host Rewriting** ([`dashboard/src/proxy.ts`](../dashboard/src/proxy.ts)): Incoming hosts starting with `ADMIN_SUBDOMAIN_PREFIX` (`admin`) rewrite internally to `/admin/*`. Access to `/admin/*` from non-admin hosts is blocked (`404`) unless `ADMIN_ALLOW_PATH_FALLBACK=true` is set for local workarounds.
- **RBAC** ([`dashboard/src/app/lib/auth.ts`](../dashboard/src/app/lib/auth.ts)):
  - `user`: Standard job seeker workspace access only.
  - `admin`: Full access to Admin Console (`/admin/*`), user management, behavior analytics, system diagnostics, and market sentiment snapshots.
  - `superadmin`: Elevated operator role for admin governance and sensitive system actions.
- **Audit Trail** ([`dashboard/src/app/lib/adminAudit.ts`](../dashboard/src/app/lib/adminAudit.ts)): All admin mutations append structured records to `admin_audit_logs`.

### Seeding Admin Accounts
Run from `dashboard/`:
```bash
npm.cmd run seed:admin -- --email admin@example.com --password "YourStrongPassword1!"
# Promote/seed a superadmin:
npm.cmd run seed:admin -- --email root@example.com --password "YourStrongPassword1!" --role superadmin
```
Fallback environment variables (`ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_NAME`, `ADMIN_SEED_ROLE`) are read from the root `.env` when CLI arguments are omitted.

### Behavior Telemetry & Market Sentiment
- **Telemetry Ingestion**: `BehaviorTracker.tsx` dispatches interaction events to `POST /api/telemetry/event`, persisted in `user_behavior_events`.
- **Macro Sentiment Engine** ([`market_sentiment.py`](../market_sentiment.py)): Aggregates cross-user anonymized hiring trends (reply rates, match score distributions, role/location demand, portal throughput) into `market_sentiment_snapshots`.
- **$k$-Anonymity Protection**: Controlled by `MARKET_SENTIMENT_MIN_COHORT_USERS` (default `5`). Any cohort slice with fewer than $k$ distinct users is suppressed from granular breakdowns.
- **Tests**: `tests/test_market_sentiment.py`.
