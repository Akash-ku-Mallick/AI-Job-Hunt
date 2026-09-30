# Automation worker

A long-running process (`automation_worker.py`) that scrapes on a schedule, sends each new
qualified job through JD automation, finds a recruiter email, and then either sends the
outreach email automatically or asks the user on Telegram.

## Rules

- **Auto-send**: score >= `autoSend.minScore` (default 85) AND a verified recruiter email
  (`emailVerified: true`) AND inside active hours AND under the daily cap AND no email sent to
  that company in the last 30 days → sent without asking.
- **Everything else is manual**: the job is queued and the user decides on Telegram or the
  dashboard (send / skip / supply an email).
- The Python worker is the only process that sends email. The dashboard and MCP only change
  queue status (`approved`) or insert commands; the worker picks them up.

## MongoDB collections

### `automation_settings` (one document per user)

| Field | Type | Default |
|---|---|---|
| `userId` | ObjectId | - |
| `enabled` | bool | false |
| `intervalMinutes` | int (min 30) | 180 |
| `sources` | string[] of `linkedin`, `indeed`, `hirist`, `naukri` | `["linkedin","indeed","naukri"]` |
| `activeHours` | `{start: "HH:MM", end: "HH:MM"}` local time | `{start:"09:00", end:"21:00"}` |
| `maxJobsPerRun` | int | 25 |
| `dailyEmailCap` | int | 12 |
| `autoSend` | `{enabled: bool, minScore: number, requireVerified: bool}` | `{enabled:true, minScore:85, requireVerified:true}` |
| `paused` | bool | false |
| `lastRunAt`, `nextRunAt` | Date | - |
| `lastRunStatus` | `"ok"`, `"error"`, `"auth_required"`, `"skipped"` | - |
| `lastRunSummary` | `{scraped, qualified, autoSent, queued, errors: string[]}` | - |
| `updatedAt` | Date | - |

The dashboard writes the settings; the worker writes `lastRun*` / `nextRunAt`.

### `automation_queue`

| Field | Type |
|---|---|
| `userId` | ObjectId |
| `jobRef` | string (job `ReferenceURL`) |
| `title`, `company`, `location` | string |
| `score` | number |
| `status` | `pending_email`, `pending_approval`, `approved`, `sending`, `sent`, `skipped`, `failed` |
| `contactEmail`, `contactName` | string / null |
| `emailVerified` | bool |
| `draft` | `{subject, body}` |
| `resumeUrl` | string / null |
| `reason` | string (why it was not auto-sent) |
| `telegramMessageId` | int / null |
| `createdAt`, `updatedAt`, `sentAt` | Date |
| `error` | string / null |

Unique on `(userId, jobRef)`.

| Status | Meaning |
|---|---|
| `pending_email` | No recruiter email found; the user must supply one. |
| `pending_approval` | Email found but unverified, or score below the auto-send threshold. |
| `approved` | The user said send; the worker sends within ~15 s. |
| `sent` / `skipped` / `failed` | Final states. |

### `automation_commands`

`{userId, command: "run" | "pause" | "resume", source: "dashboard" | "telegram" | "mcp", createdAt, consumedAt: null}`

The worker polls this collection every ~10 s and sets `consumedAt` when it handles a command.

### `automation_runs`

`{userId, startedAt, finishedAt, trigger: "schedule" | "manual", status, summary, log: string[]}`

### `automation_heartbeat`

A single document `{_id: "worker", updatedAt, pid, version}`, updated every ~30 s. The
dashboard shows "worker offline" when `updatedAt` is older than 2 minutes.

## Login detection

When a scraper finds it is logged out (LinkedIn authwall, login or checkpoint page), it raises
`ScraperAuthError(provider, message)` from `scraper_engine/base.py`. The pipeline then:

- skips that provider and continues with the other sources;
- writes the sidecar `.pipeline_auth.json` in the repository root:
  `{authRequired: ["linkedin"], message, at, userId}` (Python never writes `.pipeline_status.json`;
  only the dashboard does);
- prints a line starting `[AUTH_REQUIRED] linkedin:`.

The next successful scrape of that provider removes it from the sidecar (the file is deleted when
the list is empty). `authenticated_scraper.py` does the same and exits with code 3 when logged out.
A page that shows job cards never counts as logged out.

The worker records `lastRunStatus: "auth_required"` and sends a Telegram message asking the
user to log in again. The dashboard shows a banner.

## Telegram

- The bot uses the user's existing email config (`telegram.botToken`, `telegram.chatId`).
- It is long-polled (`getUpdates`) inside the worker, so no public URL is needed.
- It only accepts messages from the configured `chatId`.
- The `getUpdates` offset is stored in `automation_settings.telegramOffset`.
- Commands: `/status`, `/run`, `/pause`, `/resume`, `/queue`, `/today`, `/help`.
- Queue cards have inline buttons `Send`, `Skip`, `Change email`.
- Replying to a card with an email address sets `contactEmail` and moves the item to
  `pending_approval`; the card is then re-sent with a `Send` button.

## Dashboard

Page: `/automation` (status card, settings form, queue). All routes use `requireAuth` and
filter by the signed-in user's `userId`.

| Route | Purpose |
|---|---|
| `GET/PUT /api/automation/settings` | Read settings merged with the defaults above / save them. PUT validates (`intervalMinutes >= 30`, sources subset, `HH:MM`, caps 1-50, `minScore` 50-100), never accepts `lastRun*`, `nextRunAt` or `telegramOffset`, and sets `nextRunAt = now` when enabling or changing the interval. |
| `GET /api/automation/status` | Settings, `workerOnline` (heartbeat < 2 min), `lastRun`, `todaySent`, `queueCounts`, `authRequired`. |
| `POST /api/automation/run` | Inserts `automation_commands` `{command: "run" \| "pause" \| "resume", source: "dashboard"}`. Pause/resume also set `automation_settings.paused` immediately. |
| `GET /api/automation/queue?status=&page=&limit=` | Newest first; without `status`, `sent` and `skipped` are excluded. |
| `PATCH /api/automation/queue/:id` | `{action: "send" \| "skip" \| "set_email" \| "edit_draft", email?, subject?, body?}`. `send` only sets `approved` (from `pending_approval`, or from `pending_email` when `email` is given). `set_email` sets `contactEmail`, `emailVerified: false`, `pending_approval`. |

- `todaySent` = queue items with `status: "sent"` and `sentAt` today (local time) only. Every email
  the worker sends, auto-sent ones included, is a queue item with `status: "sent"` and `sentAt`;
  `summary.autoSent` in `automation_runs` is for reporting only and must not be added again.
- `authRequired` is the union of `authRequired` in `.pipeline_status.json` and in the
  `.pipeline_auth.json` sidecar (`{authRequired: string[], message}`) in the repository root.
  `/api/pipeline/status` and `/api/pipeline/events` return it too, so the scraper page shows the
  same banner.
- `POST /api/migrate` creates the indexes `automation_queue (userId, jobRef)` unique,
  `automation_queue (userId, status, createdAt)` and `automation_commands (userId, consumedAt)`.

## Worker behaviour details

- **Run**: skipped (`lastRunStatus: "skipped"`) while `.pipeline_status.json` says `Running` with a
  live pid, or while another automation run holds `.automation_run.lock` (repo root, contains the
  pid). Otherwise it runs `scraper_pipeline.py --sources <settings.sources> --user-id <id>
  --max-jobs-per-source <maxJobsPerRun>` (no `--auto-apply`), then takes that user's jobs with
  `Status: "Filtered"` created/updated since the run started and not yet queued (best score first,
  up to `maxJobsPerRun`). Each goes through `jd_parser.py` (180 s timeout), then contact lookup.
  After queuing, the job's `Status` becomes `Pending Outreach` or `Enriched (No Email)`, as the
  old auto-apply did; a sent job becomes `Auto-Applied` (auto-send) or `Outreach Sent` (approved).
- **Contact choice**: an `hr_contacts` entry with `verificationStatus: "deliverable"`, then an email
  printed in the JD itself (counted as verified), then other `hr_contacts` emails and the job's
  `ContactEmail` (checked with the SMTP verifier; verified only when deliverable; known-undeliverable
  addresses are never used).
- **Draft**: the user's `emailConfig.template` (`{firstName}`, `{title}`, `{company}`,
  `{jobRoleSentence}`); without one, jd_parser's LLM draft for the primary user, else a plain default.
  The user's uploaded resume is attached as a PDF.
- **Send checks** (inside `send_queue_item`, for every send): the daily cap (queue items sent today)
  and no email to the same recipient in 30 days. The 30-day company rule is also enforced for
  auto-send; for a send the user approved, the card already showed that reason, so it is allowed.
  When the cap is reached an `approved` item stays `approved` and is sent the next day.
- An item stuck in `sending` for more than 10 minutes (worker killed mid-send) is marked `failed`
  at startup.
- Extra fields the worker writes: queue `normalizedCompany`, `contactSource`, `autoSent`;
  commands `result`; heartbeat `users`, `running`; settings `telegramOffset`.
- **Telegram**: `/pause` and `/resume` set `paused` directly and also insert a command (handled
  idempotently, like the dashboard's). Cards are sent for new manual items (`pending_email`,
  `pending_approval`, and items whose send failed); `Send` approves and sends immediately. The run
  summary is sent only when a job qualified, something was queued/sent, or the run failed. The bot
  token and chat id come from `users.emailConfig.telegram`; `email_config.json` and the
  `TELEGRAM_*` env vars are used only for the primary user.

## Running the worker

```
scripts\start_automation_worker.bat                  # foreground, Ctrl+C to stop
venv\Scripts\python.exe automation_worker.py --once  # one run for each enabled user
venv\Scripts\python.exe automation_worker.py --once --dry-run --user-id <id>
```

`--dry-run` reads settings and jobs but never scrapes, never runs jd_parser, never sends email or
Telegram messages and never writes to MongoDB. Only one worker runs at a time
(`.automation_worker.lock`). Logs: `logs/automation_worker.log` (rotating) and
`logs/automation_scrape.log` (scraper output).

To start it automatically at logon (restarts on failure, 3 x 1 min, no time limit, only while you
are logged on because the LinkedIn scraper needs your desktop session):

```
powershell -ExecutionPolicy Bypass -File scripts\install_automation_task.ps1
powershell -ExecutionPolicy Bypass -File scripts\install_automation_task.ps1 -Uninstall
```

MCP tools (for Antigravity): `run_automation(user?)`, `automation_status(user?)`,
`list_automation_queue(status, limit, user?)`, `resolve_queue_item(item_id, action: send|skip, email?)`.
They only insert commands or change queue status; the worker does the sending.

## MCP scrape and search-config tools

`scrape_jobs(sources?, max_jobs=25, workers=3, role?, location?)`, `scrape_status(run_id?)`,
`stop_scrape(run_id?, force=false)`, `get_search_config(source)`,
`update_search_config(source, changes, target_index?)` (logic in `mcp_server/scrape_tools.py`).

One scrape at a time. `scrape_jobs` refuses to start when any of these holds a live pid:
- `.pipeline_status.json` with status `Running`/`Paused` (dashboard run, or an MCP run - see below)
- `.automation_run.lock` (automation worker run)
- `.mcp_scrape.json` with status `running` (earlier MCP scrape)

The dashboard's `POST /api/pipeline/start` returns 409 while `.automation_run.lock` or `.mcp_scrape.json` holds a
live pid, and the worker already skips while `.pipeline_status.json` says `Running`, so all three starters
exclude each other.

An MCP run starts `mcp_server/scrape_runner.py` detached (Windows: `CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS`;
the pipeline child gets `CREATE_NO_WINDOW`). The runner:
- runs `scraper_pipeline.py -u --workers N --sources ... --max-jobs M --user-id <primary> [--role R] [--location L]`
- writes every output line to `logs/mcp_scrape_<run_id>.log` and mirrors it to `.pipeline.log` (truncated at start,
  like the dashboard does), so the dashboard's status/SSE log view works
- writes `.pipeline_status.json` as `{status: "Running", pid, exitCode: null, sources, startedBy: "mcp", runId}`
  and at exit `Success`/`Failed` with the exit code (it never overwrites another run's status)
- appends `[MCP_SCRAPE_EXIT] code=N` and updates `logs/mcp_scrape_<run_id>.json` + `.mcp_scrape.json`
  (`status: running|finished|failed|stopped`)

`stop_scrape` kills the runner's process tree (`taskkill /T /F /PID`, which includes the pipeline and its browsers),
marks the run `stopped`, sets `.pipeline_status.json` to `Failed` (exitCode -1) and logs `[MCP_SCRAPE_STOPPED]`.
Dashboard-started runs are only stopped with `force=true`; the worker is never stopped.

`scraper_pipeline.py` flags used by MCP: `--role` / `--location` override the loaded provider configs in memory
for that run only (a saved `customUrl` is ignored and LinkedIn's targets collapse into one), `--max-jobs`
overrides a provider's saved `maxJobs`. Saved configs are never changed by them.

Search configs are read from / written to `user_search_configs.providers.<source>` for the primary user (the
Configs page's storage; `<source>_config.json` only in no-database mode). Editable fields: role, location,
workMode, experience, datePosted (-> indeed `fromage`, hirist `posting`, naukri `jobAge`; LinkedIn is fixed to
24 h), fromage, radius, posting, jobAge, minexp, maxexp, salaryMin, salaryCurrency (INR/USD), salaryPeriod
(Monthly/Yearly), minScore (0-100), maxJobs (1-200), llmModel, customInstructions, isEnabled, customUrl. LinkedIn
target fields go to `searches[target_index]` and target 0 is mirrored to the root fields like the dashboard's POST.
