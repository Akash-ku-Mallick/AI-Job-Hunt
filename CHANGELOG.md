# Changelog

All notable user-facing changes to **AI Job Hunt Agent** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.3.0] - 2026-12-10

### Added
- **Multi-Provider AI Engine Queue & OpenRouter Integration (`groq_client.py`, `/api/system/ai-models`, `/api/profile/ai-preferences`, `SidebarAiEngine.tsx`)**
  - Added OpenRouter provider routing alongside Groq and Local Ollama (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `AI_PROVIDER`) with automatic rate-limit failover across an ordered queue and TTL catalog caching.
  - Added MongoDB-backed `ai_models` catalog with auth-guarded `GET /api/system/ai-models` for all users and admin-only `POST`/`PUT`/`DELETE` management endpoints.
  - Added the global **AI engine** card and queue configurator modal in the sidebar (`SidebarAiEngineCard`, `SidebarAiEngineModal`) with live OpenRouter remaining credit lookup, 30-day/today token & spend telemetry (`ai_usage_logs`), queue ordering (up to 10 models), and confirmation dialogs via `useConfirm()`.
- **LinkedIn Intent Prospect Scraper & SmartLists (`campaigns/prospect_scraper.py`, `/hr-pipeline/outreach/prospects`)**
  - Added signal-based LinkedIn prospect scraping, SmartList filtering, confirmation modal styling (`ImportLinkedInDrawer`), and live 2D run visualization.
- **Account Removal Controls (`/profile`)**
  - Added confirmation-guarded account access revocation and full platform removal actions.

### Changed
- **Centralized AI Model Selection & UI Polish**
  - Replaced separate AI model selectors across all six portal configurators and `/jd-automation/config` with `GlobalAiEngineBadge` linked to the shared sidebar engine queue, and highlighted zero-cost free models in `DarkSelect` and the queue editor.
  - Redesigned `SidebarAiEngineCard` to Ink surfaces, tabular monospace telemetry, and aligned icon sizing, and reorganized `/profile` into a lazy-loaded tabbed workspace (`ProfileWorkspace`).
  - Upgraded subject line writing and variant selection across `OutreachSuite` and outreach generation.

### Fixed
- **UI Rendering Performance & Scroll Containment**
  - Deferred `SidebarAiEngineModalContent` data subscriptions until opened, memoized `DarkSelect` Emotion styles and switched portal mounting to `useSyncExternalStore`, gated hidden mobile `SidebarAiEngineCard` mounts on `isMobileOpen`, replaced stacked `backdrop-blur-sm` overlays in `SidebarAiEngineModal` and `ConfirmModalProvider` with flat dark scrims, and isolated vertical scrolling strictly to the queue list.
- **Security & Scoping Hardening**
  - Added strict user-ID validation in `python.ts`, strict user scoping on `ai_usage_logs` and route handlers (`/api/profile/ai-preferences`, `/api/outreach/prospects/[id]`, `/api/jd-automation/tailored-resume`, `/api/admin/market-sentiment`, `/api/scraper/start`), and model ID validation in `aiModels.ts`.

---

## [0.2.0] - 2026-12-03

### Added
- **HTML Run Reports & Cloudflare Quick Tunnel (`reporting/`, `templates/run_report.html`)**
  - Generates self-contained HTML run summary dashboards into gitignored `reports/` whenever Automation, Scraper, or Campaign runs finish.
  - Serves generated reports over a hardened `127.0.0.1` HTTP static server (`REPORT_SERVER_PORT=8787`) and on-demand `cloudflared` Mode 1 Quick Tunnels with automatic retention cleanup (`REPORTS_RETENTION_DAYS=14`) and token-guarded `/reports` index forwarding.
- **Process Completion Push Notifications (`reporting/fcm_client.py`, `dashboard/public/firebase-messaging-sw.js`)**
  - Sends Telegram inline action links (`Open HTML Dashboard`) and Firebase Cloud Messaging (FCM HTTP v1) Web Push notifications for both desktop browsers and mobile HTTPS pairing sessions.
  - Added `/api/notifications/{fcm-token,fcm-pair,tunnel,reports,test}` routes, RTK Query slice (`notificationsApi.ts`), and the **Run Reports, Cloudflare Tunnel & Push Alerts** panel in `/configs` with loading skeletons, single-report and bulk-report cleanup with confirmation dialogs, and forwarded URL copy actions.
- **Lazy-Loaded Tabbed Configuration Workspace (`dashboard/src/app/(dashboard)/configs/page.tsx`)**
  - Replaced the eager 12-card wall on `/configs` with four category tabs (**Sources**, **AI & Pipeline**, **Reports & Alerts**, **Outreach**), `next/dynamic` single-section lazy mounting, URL state sync (`?tab=...&panel=...`), and a `/` quick-jump search input.
- **MyGreenhouse Job Provider & Recruitment Agencies Workspace (`scraper_engine/greenhouse_provider.py`, `/agencies`)**
  - Added `my.greenhouse.io` job scraping with deferred Inertia extraction and configuration controls, plus a dedicated `/agencies` workspace for agency contact discovery and CV outreach.
- **Live 2D Campus Visualizer & Campaign Worker (`campaigns/`, pipeline events)**
  - Added structured pipeline event streaming, standalone campaign scheduler worker, and the Smallville 2D pipeline office visualizer configurable from `/configs`.

### Changed
- **Navigation & UI Polish**
  - Grouped the dashboard sidebar into collapsible workflow categories (`Acquisition`, `Outreach & channels`, `Insights`, `Workspace`).
  - Standardized configurator cards onto Ink surfaces (`#121622` / `#0d1018`), nested radii, sentence-case typography, tabular numbers, explicit color/border transitions, and shared `ConfirmTrashButton` + `getApiErrorMessage` helpers.
  - Collapsed the floating diagnostics indicator (`ConfigDiagnosticsModal`) into a compact spring-animated circular trigger when idle.

### Fixed
- **Data Integrity & Client State**
  - Resolved duplicate entries in the `/agencies` listing and migrated remaining client fetches to RTK Query.
  - Eliminated cascading `useEffect` state mirrors and `any` casts across `/configs` panel components.

---

## [0.1.0] - 2026-11-25

### Added
- Core Next.js 16 dashboard (`admin.*` subdomain RBAC console, `/jd-automation`, `/hr-pipeline`, `/analytics`), Python AI/scraping/outreach backend, autonomous worker (`automation_worker.py`), privacy-scoped IMAP email watcher (`email_tracker.py`, `email_watcher.py`), market sentiment snapshots (`market_sentiment.py`), and `job-hunt-agent` MCP server.
