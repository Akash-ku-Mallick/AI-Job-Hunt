# AI Job Hunt Agent - MCP Server

A Model Context Protocol (MCP) server that exposes the entire automation pipeline of the AI Job Hunt Agent to **Antigravity v2 (Gemini)**, **Claude (Desktop & Code)**, and **Codex / ChatGPT**.

---

## Architecture Overview

```
                        ┌──────────────────────────────────────────────┐
                        │   AI Client (Antigravity v2 / Claude / Codex) │
                        └──────────────────────┬───────────────────────┘
                                               │ Stdio (MCP Protocol)
                                               ▼
                        ┌──────────────────────────────────────────────┐
                        │             mcp_server/server.py             │
                        └──────┬───────┬───────┬───────┬────────┬──────┘
                               │       │       │       │        │
           ┌───────────────────┘       │       │       │        └────────────────────┐
           ▼                           ▼       ▼       ▼                             ▼
┌────────────────────┐      ┌─────────────┐ ┌────────────────┐ ┌────────────────┐ ┌─────────────────┐
│   jd_parser.py     │      │mongo_client │ │ hr_pipeline.py │ │email_verifier  │ │  doc_generator  │
│(CV Match, Scraping,│      │ (Jobs, HR,  │ │  (Recruiter    │ │ (MX, SMTP,     │ │ (Tailored CV &  │
│ Company Research)  │      │  Outreach)  │ │  Permutations) │ │  Catch-all)    │ │  Cover Letter)  │
└────────────────────┘      └─────────────┘ └────────────────┘ └────────────────┘ └─────────────────┘
```

---

## Available MCP Tools

| Tool Name | Parameters | Description |
| :--- | :--- | :--- |
| **`analyze_job`** | `url` (str), `text` (str), `fast_mode` (bool) | Scrapes posting, parses JD, evaluates CV match score (0-100), acceptance chance %, prep topics, fetches company intelligence, generates personalized cold email & WhatsApp outreach drafts, and syncs to MongoDB. |
| **`list_jobs`** | `min_score` (int), `status` (str), `company_query` (str), `limit` (int), `include_description` (bool) | Queries saved job postings (soft-deleted jobs excluded) by score, status, or company. Descriptions are only returned when `include_description` is true. |
| **`find_recruiter`** | `job_ref` (str), `company` (str), `title` (str), `text` (str), `wait_seconds` (int 0-45) | Main entry point (hr_finder): ONE target recruiter, one email, an `emailLabel` (`verified` = mail server accepted it, the only label that is auto-sent; `likely` = pattern-built; `untested`; `unverifiable`; `invalid`), a one-line `reason`, `evidence` and timings. A slower search/SMTP check continues in the background (`background.taskId`); `wait_seconds` waits for it. |
| **`recruiter_search_status`** | `task_id` (str) | State (`queued`/`running`/`done`/`failed`) and, when done, the result of a background recruiter search. |
| **`find_hr_contacts`** | `company_name` (str), `include_phone` (bool), `limit` (int), `job_title` (str), `job_text` (str), `job_ref` (str) | Routes through hr_finder (same result as `find_recruiter`) plus up to 5 other ranked contacts at the company (name, title, label). `include_email_permutations` is accepted but ignored: guessed addresses are no longer returned. |
| **`verify_email_contact`** | `email` (str) | Checks deliverability via DNS MX lookup, catch-all detection, and an SMTP handshake. Returns the SMTP `status` (`deliverable`, `undeliverable`, `catch_all`, `unknown`, e.g. when port 25 is blocked) and the matching finder `emailLabel` (`verified`, `invalid`, `unverifiable`). |
| **`generate_application_docs`**| `company_name` (str), `job_title` (str), `job_description` (str) | Generates tailored resume (DOCX + PDF) and cover letter (DOCX + PDF) into `outputs/<Company>_<Role>/`. |
| **`log_outreach`** | `job_reference` (str), `recipient` (str), `channel` (str), `subject` (str), `body` (str), `prevent_duplicates` (bool) | Records outreach that was already sent elsewhere (this tool sends nothing). Updates job status and safeguards against duplicate outreach. `job_reference` must be the job's exact ReferenceURL. |
| **`check_inbox_replies`** | `lookback_hours` (int), `limit` (int) | Lists recruiter replies already fetched and classified by `email_watcher.py` (MongoDB `received_emails`). |
| **`get_profile_summary`** | *None* | Retrieves candidate contact info, target roles, preferred locations, and master resume status. |
| **`run_automation`** | `user` (str), `dry_run` (bool), `sources` (str), `wait_seconds` (int 0-50) | Starts an automation run (scrape, JD automation, recruiter lookup, auto-send or queue) and returns `run_id` + `mode`. Worker online: queues a `run` command carrying the run id (`worker`). Worker offline: starts a detached one-off run (`one-off`, log in `logs/automation_run_<run_id>.log`). **A real run may send emails automatically per the auto-send rules**; `dry_run=true` previews what would be sent/queued without scraping, sending or queueing (`dry-run`). `sources` overrides the saved sources for this run. Refuses a one-off while another scrape/run is active. |
| **`automation_run_status`** | `run_id` (str, or a commandId; empty = latest), `user` (str) | Live progress and results of a run: status, phase + phaseDetail (e.g. `job 4/12: Frontend Dev @ Acme`), elapsed time, counts, auto-sent emails, jobs waiting for a decision (with `queueId` for `resolve_queue_item`), errors, login-required notice, `dryRun`, `nextRunAt`; for one-off runs the last 15 log lines (secrets stripped) and whether the process is alive (a dead process = `failed`). |
| **`automation_status`** | `user` (str) | Automation settings, current/last run (id, phase, summary), worker heartbeat, emails sent today, queue counts and pending (unexpired) commands. |
| **`list_automation_queue`** | `status` (str), `limit` (int), `user` (str) | Queue items (jobs waiting for a send/skip decision, or already handled). |
| **`resolve_queue_item`** | `item_id` (str), `action` (`send`/`skip`), `email` (str) | Approves (the worker sends within ~15 s) or skips a queued job; `email` sets the recruiter address. |
| **`scrape_jobs`** | `sources` (list/str), `max_jobs` (int), `workers` (int), `role` (str), `location` (str) | Starts `scraper_pipeline.py` detached for the primary user and returns a `run_id` at once. Empty `sources` = enabled providers with a role configured. `role`/`location` are a one-run override (saved configs unchanged). Refuses while a dashboard pipeline, automation-worker run or other MCP scrape is running. |
| **`scrape_status`** | `run_id` (str) | State (running/finished/failed/stopped), elapsed time, counts parsed from the log (scraped, tier-1 passed, qualified, saved), last 25 log lines (secrets stripped) and `[AUTH_REQUIRED]` / `.pipeline_auth.json` notices. |
| **`stop_scrape`** | `run_id` (str), `force` (bool) | Kills an MCP-started scrape's process tree (`taskkill /T /F`). A dashboard-started run is only stopped with `force=true`. |
| **`get_search_config`** | `source` (str) | The user's saved LinkedIn / Indeed / Hirist / Naukri settings (LinkedIn `searches[]` targets included), secrets masked, plus the editable field list. |
| **`search_config_help`** | `source` (str, optional) | Help: lists the search-setting keys `update_search_config` accepts, with meaning, example value and aliases. Empty `source` gives an overview of all four providers. Reads nothing from the database. |
| **`update_search_config`** | `source` (str), `changes` (object), `target_index` (int) | Validated partial update written where the dashboard Configs page reads it (`user_search_configs.providers.<source>`). Returns a before/after diff; unknown fields are rejected with the allowed list. LinkedIn: `target_index` picks `searches[i]`, `= len(searches)` appends. |

Scrape runs started by `scrape_jobs` are tracked in `.mcp_scrape.json` (latest run, checked by the dashboard's
pipeline/start route and by `scrape_jobs` itself), `logs/mcp_scrape_<run_id>.json` and
`logs/mcp_scrape_<run_id>.log`. A small wrapper (`mcp_server/scrape_runner.py`) mirrors the output into
`.pipeline.log` and writes `.pipeline_status.json` in the dashboard's format, so the dashboard's pipeline view
shows the run live. Details: `docs/automation.md`.

Automation commands that the worker does not pick up within `AUTOMATION_COMMAND_TTL_SECONDS` (default 900) expire
and are never executed, so a `run` requested while the worker was offline cannot fire later.

---

## ⚡ Automated 1-Click Setup (Recommended for Any Device)

Inside the `mcp_server/` directory, run the standalone initializer for your OS:

- **Windows (PowerShell)**:
  ```powershell
  cd mcp_server
  .\init.ps1
  ```
- **Windows (Command Prompt / Double Click)**:
  ```cmd
  cd mcp_server
  init.bat
  ```
- **macOS / Linux**:
  ```bash
  cd mcp_server
  chmod +x init.sh
  ./init.sh
  ```
- **Or directly via Python**:
  ```bash
  python mcp_server/init_mcp.py
  ```

This script automatically:
1. Detects your operating system, directory path, and virtual environment.
2. Validates and installs missing MCP dependencies (`mcp`, `pydantic`).
3. Performs a startup health check on the server.
4. Registers `job-hunt-agent` into **Antigravity v2 (`~/.gemini/config/mcp_config.json`)**, **Claude Desktop**, and **Cursor (`.cursor/mcp.json`)**. It asks before changing each global config; pass `--yes` to skip the prompts.

> `.cursor/mcp.json` contains machine-specific absolute paths, so it is gitignored and generated locally.
> The server needs the MCP Python SDK 2.2+ (`mcp>=2.2.0`).

---

## Manual Setup Instructions (Optional)

Antigravity v2 automatically discovers and runs MCP servers configured in `~/.gemini/config/mcp_config.json`.

### Step 1: Open Configuration File
File location:
- **Windows**: `C:\Users\<username>\.gemini\config\mcp_config.json`

### Step 2: Add `job-hunt-agent`
Add the following entry under `"mcpServers"`:

```json
{
  "mcpServers": {
    "job-hunt-agent": {
      "command": "e:\\Personal Projects\\AI-Job-Hunt-Agent\\venv\\Scripts\\python.exe",
      "args": [
        "-m",
        "mcp_server.server"
      ],
      "cwd": "e:\\Personal Projects\\AI-Job-Hunt-Agent",
      "env": {
        "PYTHONPATH": "e:\\Personal Projects\\AI-Job-Hunt-Agent"
      }
    }
  }
}
```

### Step 3: Verify in Antigravity v2 UI
1. In the Antigravity v2 IDE / Desktop window, click **Options (`...`) > MCP Servers**.
2. You will see **`job-hunt-agent`** listed with all its tools registered and ready for model invocation.

---

## Claude Desktop / Claude Code Setup Instructions

To use this with Claude Desktop, add it to your Claude configuration file:
- **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "job-hunt-agent": {
      "command": "e:\\Personal Projects\\AI-Job-Hunt-Agent\\venv\\Scripts\\python.exe",
      "args": [
        "-m",
        "mcp_server.server"
      ],
      "cwd": "e:\\Personal Projects\\AI-Job-Hunt-Agent"
    }
  }
}
```

---

## Example Prompts to Try in Antigravity / Claude

- *"Analyze this job posting: https://www.linkedin.com/jobs/view/... and tell me my match score and generate an email pitch for the recruiter."*
- *"Show me all saved jobs with a CV match score above 80% that are still pending outreach."*
- *"Find recruiters at Swiggy and generate plausible email addresses for them."*
- *"Verify if recruiter@swiggy.in is deliverable."*
- *"Generate tailored resume and cover letter PDFs for Frontend Lead at Meesho."*
