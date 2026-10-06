# Automation worker

A long-running process (`automation_worker.py`) that scrapes on a schedule, sends each new
qualified job through JD automation, finds a recruiter email, and then either sends the
outreach email automatically or asks the user on Telegram.

## Rules

- **Auto-send**: score >= `autoSend.minScore` (default 85) AND a verified recruiter email
  (`emailVerified: true`, label `verified`) AND automation not `paused` AND automation `enabled` AND inside
  active hours AND under the daily cap AND no email sent to that company in the last 30 days → sent without
  asking. `enabled` gates auto-send the way it gates runs: a run the user started (`/run`, dashboard, MCP,
  `--once --user-id`) goes ahead while automation is off and may auto-send; unattended auto-sends (scheduled
  runs, background recruiter results) need `enabled`. `paused` blocks every auto-send, manual runs included,
  and is read again right before each send. `autoSend.requireVerified` no longer relaxes the verified rule.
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
| `emailWriting` | `"ai"` or `"template"` | `"ai"` |
| `lastRunAt`, `nextRunAt` | Date | - |
| `lastRunStatus` | `"ok"`, `"error"`, `"auth_required"`, `"skipped"`, `"cancelled"` | - |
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
| `finderEmail` | string / null: the address the recruiter lookup set; a `contactEmail` that differs from it was typed by the user |
| `emailVerified` | bool (true only when `emailLabel == "verified"`) |
| `emailLabel` | optional: `verified`, `likely`, `untested`, `unverifiable` (see docs/hr_finder.md) |
| `contactReason` | optional: one line from hr_finder (why this person / email) |
| `contactTitle` | optional: the recruiter's job title |
| `finderPass` | optional: `job_post`, `database`, `ai` or `background` |
| `finderTaskId` | optional: hr_finder background task still working on this item; `finderTaskDone: true` once the worker has read it |
| `draft` | `{subject, body, source?, archetype?}`: `source` is `ai` / `repaired` (written by outreach_writer.py), `template` or `default`; `archetype` the writer's style. Editing a draft keeps both |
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

`{userId, command: "run" | "pause" | "resume", source: "dashboard" | "telegram" | "mcp", createdAt, consumedAt: null,
runId?, sources?}`

The worker polls this collection every ~10 s and sets `consumedAt` and `result` when it handles a command.

- **Expiry**: a command not consumed within `AUTOMATION_COMMAND_TTL_SECONDS` (env, default 900, minimum 30) of its
  `createdAt` is never executed. The worker marks it `consumedAt: now, result: "expired"` on every poll and at
  startup (a command without a `createdAt` is treated as expired), and sets the run document it points to
  (`runId`) to `status: "expired"`. So a "run" requested while the worker was offline does not fire - and
  auto-send email - hours or days later when the worker next starts. This holds for dashboard, Telegram and MCP
  commands alike. Pause/resume also write `paused` directly, so an expired pause/resume loses nothing.
- `runId` (run commands): the `automation_runs` document for the run. The MCP tool creates it up front
  (`status: "queued"`); for dashboard/Telegram commands the worker creates it when it consumes the command and
  stores the id on the command. `sources` is an optional one-run override of `settings.sources`.
- `result`: `"run queued"`, `"run already queued"` (a run for that user was already waiting; this command's run
  document is closed as `skipped`), `"run already in progress"` (a run is going now, in the worker or as a live
  one-off process; nothing is queued and the run document is closed as `skipped`, `neverStarted: true`), `"ok"`, `"expired"` or `"unknown command ..."`.

### `automation_runs`

One document per run, updated while the run goes (so a run can be followed live):

| Field | Type |
|---|---|
| `userId` | ObjectId |
| `trigger` | `"schedule"`, `"manual"` |
| `source` | `"mcp"`, `"dashboard"`, `"telegram"` or null (who asked for a manual run) |
| `mode` | `"worker"`, `"one-off"`, `"dry-run"` (set for runs started by the MCP tool) |
| `status` | `"queued"`, `"running"`, then `"ok"`, `"error"`, `"auth_required"`, `"skipped"`; also `"expired"` (command never picked up), `"failed"` (a one-off run that could not be started), `"cancelled"` (the user paused during the run) and `"abandoned"` (see below) |
| `phase` | `"queued"`, `"scraping"`, `"processing"`, `"done"` |
| `phaseDetail` | string, e.g. `"LinkedIn 18 scraped; now: Naukri"`, `"job 4/12: Frontend Dev @ Acme"` |
| `summary` | `{scraped, qualified, autoSent, queued, skipped, errors: string[]}`, running counts |
| `items` | one entry appended per processed job (below) |
| `dryRun` | bool; in a dry run `summary.autoSent` / `queued` count what *would* be sent / queued |
| `sources` | the sources this run used |
| `cancelRequested` | bool, set by Pause on the user's queued/running runs; the run stops after its current step |
| `neverStarted` | bool, set on queued runs closed as `abandoned` or `skipped`; the status card ignores them |
| `pid`, `logFile` | the process running it; the log of a one-off run |
| `createdAt`, `startedAt`, `updatedAt`, `finishedAt` | Date (`updatedAt` moves with every progress update) |
| `log` | string[] (written when the run finishes) |

`items[]`: `{jobRef, title, company, score, outcome, reason, contactEmail, emailVerified, queueId, emailLabel, contactReason, finderPass, finderTaskId}` with `outcome`
`"auto_sent"`, `"queued_pending_approval"`, `"queued_pending_email"`, `"would_auto_send"` / `"would_queue"` (dry run),
`"skipped"` (already sent/skipped earlier) or `"error"`. `queueId` is the `automation_queue` id (null in a dry run).

During `scraping` the scraper's output goes to `logs/automation_scrape_live.log`; every ~10 s the runner reads it
and writes the per-source counts to `phaseDetail` and `summary.scraped`. A run counts as live while its status is
`queued`/`running` and `updatedAt` is less than 10 minutes old. **Stale runs**: a `running` run whose `pid` is gone (worker stopped or restarted,
one-off process died) is marked `abandoned` with a reason in `phaseDetail`; so is a `queued` run with no live pid,
older than a minute and with no unexpired command waiting for it (`neverStarted: true`). The worker does this at
startup (`runner.fail_stale_runs`), and `GET /api/automation/status` and `POST /api/automation/run` do it for the
signed-in user's runs (a pid is checked with `process.kill(pid, 0)`).

**Pause during a run**: Pause (dashboard, Telegram, MCP) sets `paused` and `cancelRequested` on the user's active
runs (the dashboard writes it directly; the worker's `pause` command handler does too). The run checks it every 2 s
while scraping - it then kills the scraper's process tree (`taskkill /T /F` on Windows) - and before each job, then
ends as `cancelled` with `phaseDetail` "paused by user ..." (no run summary message). Works for one-off runs too.

**Unattended scrapes**: the runner starts `scraper_pipeline.py` with `JOBHUNT_UNATTENDED=1`, so scrapers skip a
source on a CAPTCHA instead of waiting for a person.

### `automation_heartbeat`

A single document `{_id: "worker", updatedAt, pid, version}`, updated every ~30 s. The
dashboard shows "worker offline" when `updatedAt` is older than 2 minutes. On a graceful stop the worker writes a
final heartbeat with `stopped: true` and `updatedAt` set to 1970, so the dashboard shows offline at once.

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
- Commands: `/status`, `/run`, `/pause`, `/resume`, `/queue`, `/today`, `/help`. `/status` shows a
  "Run in progress" line (phase, phaseDetail, counts so far) while a run is live.
- The run-summary message lists what was auto-sent and what is waiting (at most 10 lines).
- Queue cards have inline buttons `Send`, `Skip`, `Change email`.
- Replying to a card with an email address sets `contactEmail` and moves the item to
  `pending_approval`; the card is then re-sent with a `Send` button.

## Dashboard

Page: `/automation` (status card, settings form, queue). All routes use `requireAuth` and
filter by the signed-in user's `userId`.

| Route | Purpose |
|---|---|
| `GET/PUT /api/automation/settings` | Read settings merged with the defaults above / save them. PUT validates (`intervalMinutes >= 30`, sources subset, `HH:MM`, caps 1-50, `minScore` 50-100), never accepts `lastRun*`, `nextRunAt` or `telegramOffset`, and sets `nextRunAt = now` when enabling or changing the interval. |
| `GET /api/automation/status` | Settings, `workerOnline` (heartbeat < 2 min), `lastRun` (the latest run that actually ran: not `queued`/`skipped`/`expired`/`neverStarted`, so an abandoned duplicate never hides the real run's status and errors), `todaySent`, `queueCounts`, `authRequired`. |
| `POST /api/automation/run` | `run` while a run is active: nothing is queued (`alreadyRunning: true`, "A run is already in progress"). `run` with the worker online: inserts `automation_commands` `{command: "run", source: "dashboard"}`. `run` with the worker offline: starts a one-off run on this PC (creates the run document, spawns `automation_worker.py --once --user-id <id> --run-id <run id>` detached, log `logs/automation_run_<id>.log`; no command is left behind and unconsumed `run` commands are closed) unless a scrape/run holds the machine (409). `pause`/`resume` insert a command and set `automation_settings.paused` immediately; `pause` also sets `cancelRequested` on active runs. |
| `POST /api/automation/worker` | Starts the long-running worker detached, without a console window (same as `scripts\start_automation_worker.bat`). On Windows (also for the one-off run) the process is created through WMI (`Win32_Process.Create`, output appended to the log via `cmd /c`), so it is not in the dashboard's process tree: restarting `next dev` does not kill it. The returned pid is that cmd.exe's (it lives as long as python); python writes its own pid when it starts. If WMI fails, a plain detached spawn is used. 409 while the heartbeat is fresh or `.automation_worker.lock` is held by a live process. The page shows "Start worker" while the worker is offline. |
| `DELETE /api/automation/worker` | Stops the worker. Not running: 200 `{stopped: false, message: "Worker is not running"}`. Otherwise inserts a `stop` command, sets `cancelRequested` on the user's active runs, and waits up to ~75 s for the worker pid (from `.automation_worker.lock`, and the heartbeat while fresh) to exit. If it is still alive, `taskkill /PID <pid> /T /F` kills that recorded tree only, the stop command is closed (`worker force-stopped`), still-active runs become `cancelled` ("stopped by user") and the heartbeat is marked stale. Returns `{stopped, forced, message}`. The page shows "Stop worker" (with a confirm) while the worker is online. |
| `GET /api/automation/queue?status=&page=&limit=` | Newest first; without `status`, `sent` and `skipped` are excluded. |
| `PATCH /api/automation/queue/:id` | `{action: "send" \| "skip" \| "set_email" \| "edit_draft" \| "rewrite" \| "research", email?, subject?, body?}`. `send` only sets `approved` (from `pending_approval`, or from `pending_email` when `email` is given). `set_email` sets `contactEmail`, `emailVerified: false`, `pending_approval`. |
| `POST /api/automation/resolve` | Spawns `automation_worker.py --resolve-only --user-id <id>` detached and returns (the dashboard refetches the queue a few seconds later). Shown as "Check recruiter results" in the queue panel when the worker is offline and items are in `pending_email`. |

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
  up to `maxJobsPerRun`), then, with what is left of that limit, the **backlog**: `Filtered` jobs of the last 3 days
  (`runner.BACKLOG_DAYS`) that an earlier run qualified but never queued (killed run, limit reached); a job already in
  the queue in any status (pending, sent, skipped) is never picked again. Each goes through `jd_parser.py` (180 s timeout), then contact lookup.
  After queuing, the job's `Status` becomes `Pending Outreach` or `Enriched (No Email)`, as the
  old auto-apply did; a sent job becomes `Auto-Applied` (auto-send) or `Outreach Sent` (approved).
- **Contact choice**: `hr_finder.find_recruiter(job, user_id, background=...)` (see docs/hr_finder.md),
  `persist=False` on a dry run. `background="thread"` inside the long-running worker; a `--once` run uses
  `"process"` (detached `python -m hr_finder.cli task`) because the process exits when its run ends and would
  take thread tasks with it. An email the JD parser extracted is handed over as part of the job text.
  `emailVerified` is true ONLY for label `verified` (the mail server accepted it); an address printed in the post
  is `untested`, a pattern-built one is `likely`, a catch-all domain is `unverifiable`, `invalid` is never used.
  Only `verified` is auto-sent (whatever `autoSend.requireVerified` says); any other label is queued with a
  reason such as "Recruiter email is 'likely' (not verified)". Telegram cards show name/title, the email with its label in
  words (Verified / Likely / Not checked yet / Can't be verified) and the one-line reason.
- **Background search**: when the finder has no email yet and starts a background task, the job is queued as
  `pending_email` with reason "Searching for a recruiter…" and `finderTaskId`. Every ~20 s the worker reads
  those tasks (`hr_finder.get_task`, oldest items first); when one finishes with an email it fills
  `contactEmail`, `finderEmail`, `contactName`, `emailLabel`, moves the item to `pending_approval` and sends the
  updated card, or auto-sends when the label is `verified` and all auto-send rules pass. A verify task may replace
  the finder's address with a better candidate (e.g. a rejected pattern guess -> the accepted one); when the mail
  server rejected the finder's address (`invalid`) it is removed and the item goes back to `pending_email`
  ("The mail server rejected ..."). An address the user typed (`contactEmail` != `finderEmail`; items without
  `finderEmail` count as typed) is never replaced or removed. Every write is conditional on the `status` and
  `contactEmail` the worker read, so an approval or new email the user saves meanwhile wins and nothing is
  auto-sent. A failed search leaves the item `pending_email` ("No recruiter email found"); a task still
  `queued`/`running` 30 minutes after its last update is given up ("Recruiter search did not finish").
- **Draft**: with `emailWriting: "ai"` (default) `outreach_writer.write_message("email", ...)` writes the email
  from the user's own record (resume profile via `load_candidate`, `writingSamples`), the job description, company
  research when the job has it, the found recruiter's name/title and the user's last 10 queue drafts (to avoid
  repeats). It stores `draft.source` (`ai` / `repaired`) and `draft.archetype`. If the writer fails or falls back,
  the user's `emailConfig.template` (`{firstName}`, `{title}`, `{company}`, `{jobRoleSentence}`) is used, then a
  plain default. `emailWriting: "template"` restores the old order: saved template, jd_parser's LLM draft (primary
  user), default. Dry-runs never call the LLM. The user's uploaded resume is attached as a PDF.
- **Review the first 10, then auto**: an AI-written draft (`source` `ai` / `repaired`) is auto-sent only once the user
  has already sent at least 10 AI-written emails (queue items `sent` with such a source; approving one counts).
  Until then it goes to `pending_approval` with the reason "AI-written email: review needed (N/10 reviewed)".
  Enforced in `auto_send_decision` and again in `check_send_allowed` for every auto-send. Template drafts follow the
  normal rules.
- **Rewrite with AI**: `PATCH /api/automation/queue/:id` `{action: "rewrite"}` (items `pending_email` /
  `pending_approval`) runs `outreach_writer.py --kind email --user-id <id> --job-file <json>` and replaces the draft
  (`subject`, `body`, `source`, `archetype`). The queue card shows an AI-written / Template badge.
- **Send checks** (inside `send_queue_item`, for every send): the daily cap (queue items sent today)
  and no email to the same recipient in 30 days. The 30-day company rule, `paused` and the verified address
  are also enforced for auto-send; for a send the user approved, the card already showed that reason, so it is
  allowed. The item is claimed (`sending`) only while it still has the address the sender read.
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

- **Failures never stop a run**: an exception (or `SystemExit`) from one job's JD parsing / contact lookup /
  queueing is logged, the item is recorded with `outcome: "error"` and the run goes on with the next job. The run
  document always gets a final status: `run_for_user` closes it in a `finally` (and `--once` does the same for
  `KeyboardInterrupt`); uncaught exceptions are logged by `sys.excepthook` (stderr = the run log), `faulthandler` is
  on, and a normal exit logs "Process N exiting normally". A one-off process killed from outside (TerminateProcess,
  `taskkill /T` on an ancestor) cannot log anything: its run log just ends, the run becomes `abandoned` and
  `.automation_run.lock` keeps the dead pid until the next run takes it over (`PidLock` treats a lock whose pid is
  gone, or an empty one, as stale and removes it; covered by a test). The jobs it had not queued are picked
  up by the next run (backlog above).

## Stopping the worker

The dashboard starts the worker with no console, so Ctrl+C cannot reach it. Use **Stop worker** on the Automation page
(`DELETE /api/automation/worker`). It sends the worker a `stop` command (polled every ~10 s, expires after 15 min like
the others): the worker cancels its active run, which ends as `cancelled` after its current step (the scraper tree is
killed), drops queued runs, starts nothing new, then shuts down like the signal handler does (locks released, final
heartbeat "stopped", log line "Stopped by user."). It waits at most 60 s for the current step; the dashboard waits
~75 s and then force-kills the worker's process tree. A worker started from a console still stops with Ctrl+C.

**Pause vs Stop**: Pause sets `paused` and cancels the active run, but the worker process keeps running (heartbeat,
Telegram, sending approved items) and Resume continues scheduling. Stop ends the process: nothing runs, polls or sends
until you press Start worker again; the `paused` setting is not changed.

## Recruiter results without the long-running worker

Background search results are applied by `resolve_finder_tasks`, normally every ~20 s inside the worker. With the
worker stopped:

- `automation_worker.py --resolve-only [--user-id <id>]` runs that step once and exits (same rules: compare-and-set,
  auto-send only when every rule passes, so nothing is sent while automation is paused; a task still queued/running
  after 30 min counts as finished without a result, so items stuck behind a dead process are released). Logs to
  `logs/automation_worker.log`; it does not take the worker lock.
- A `--once` run calls it at the end of the run.
- **Search again** (`PATCH /api/automation/queue/:id {action: "research"}`, `pending_email` items only, refused while
  a search younger than 30 min is still running) spawns `automation_worker.py --research-item <id> --user-id <id>`.
  It starts a new hr_finder search that ignores the 24 h dedupe (`hr_finder.tasks.force_new()`; the replaced task is
  retired) and stores the new `finderTaskId` on the item (`finderTaskDone: false`); apply the result with
  `--resolve-only`. hr_finder's own caps still apply (web search, SMTP checks, Apollo only when allowed). Dedupe
  never reuses a task that has been queued/running longer than `STUCK_MINUTES` (30).

## Running the worker

```
scripts\start_automation_worker.bat                  # foreground, Ctrl+C to stop
venv\Scripts\python.exe automation_worker.py --once  # one run for each enabled user
venv\Scripts\python.exe automation_worker.py --once --dry-run --user-id <id>
venv\Scripts\python.exe automation_worker.py --resolve-only --user-id <id>   # apply finished recruiter searches
```

`--dry-run` reads settings and jobs but never scrapes, never runs jd_parser, never sends email or
Telegram messages and writes nothing to MongoDB except its own `automation_runs` document (`dryRun: true`,
with `items` saying what it would auto-send or queue; no indexes are created either). Its candidates are the
`Filtered` jobs since `lastRunAt`. Only one worker runs at a time
(`.automation_worker.lock`). Logs: `logs/automation_worker.log` (rotating),
`logs/automation_scrape.log` (scraper output) and `logs/automation_scrape_live.log` (the scrape in progress).

One-off run for a run document (what the MCP tool starts when the worker is offline):

```
venv\Scripts\python.exe automation_worker.py --once --user-id <id> --run-id <automation_runs id> [--dry-run] [--sources linkedin naukri]
```

With `--run-id` the process does not take `.automation_worker.lock` (it never polls Telegram or sends approved
items); `.automation_run.lock` still keeps two runs from overlapping. `--sources` overrides `settings.sources`
for that run only.

To start it automatically at logon (restarts on failure, 3 x 1 min, no time limit, only while you
are logged on because the LinkedIn scraper needs your desktop session):

```
powershell -ExecutionPolicy Bypass -File scripts\install_automation_task.ps1
powershell -ExecutionPolicy Bypass -File scripts\install_automation_task.ps1 -Uninstall
```

MCP tools (for Antigravity): `run_automation(user?, dry_run?, sources?, wait_seconds?)`,
`automation_run_status(run_id?, user?)`, `automation_status(user?)`,
`list_automation_queue(status, limit, user?)`, `resolve_queue_item(item_id, action: send|skip, email?)`
(logic for the first two in `mcp_server/automation_tools.py`). The MCP server process itself never sends email.

`run_automation`:
- Worker online (heartbeat < 2 min) and not a dry run: creates the run document (`queued`, trigger `manual`,
  source `mcp`, mode `worker`) and inserts the `run` command with `runId` (and `sources`). Returns `run_id`,
  `commandId`, mode `worker`.
- Worker offline, or `dry_run=true`: starts `automation_worker.py --once --user-id <id> --run-id <run_id>
  [--dry-run] [--sources ...]` detached (same flags as `scrape_jobs`), output in
  `logs/automation_run_<run_id>.log`. No command is inserted, so nothing is left to fire later. Refused while
  `scrape_tools.busy_reason()` reports a dashboard pipeline, MCP scrape or automation run. Returns `run_id`,
  mode `one-off` or `dry-run`, `pid`, `log_file`. A real one-off run auto-sends by the same rules as the worker.
- `sources`: one-run override of `settings.sources`. `wait_seconds` (0-50): poll the run document and include its
  status if it finishes in time; otherwise the reply says it is still running.

`automation_run_status(run_id?)` (`run_id` may also be a `commandId`; empty = latest run) returns status, phase,
phaseDetail, elapsed seconds, summary counts, `autoSent` (title, company, contactEmail), `waiting` (queueId, title,
company, score, reason, contactEmail, current queue status) with a hint to call
`resolve_queue_item(queueId, "send" | "skip", email?)`, errors, `authRequired` (`.pipeline_auth.json`), `dryRun`
(the lists are then named `wouldAutoSend` / `wouldQueue`), `nextRunAt`, and for one-off runs the last 15 log lines
(secrets stripped) and `pid_alive`. A queued/running run whose pid is gone is reported as `failed`.
`automation_status` also returns `run` (id, status, phase, phaseDetail, summary of the current/last run) and
`pendingCommands` (unconsumed commands still inside the TTL).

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
