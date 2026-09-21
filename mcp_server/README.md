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
| **`analyze_job`** | `url` (str), `text` (str), `model` (str), `fast_mode` (bool) | Scrapes posting, parses JD, evaluates CV match score (0-100), acceptance chance %, prep topics, fetches company intelligence, generates personalized cold email & WhatsApp outreach drafts, and syncs to MongoDB. |
| **`list_jobs`** | `min_score` (int), `status` (str), `company_query` (str), `limit` (int) | Queries and filters saved job postings from MongoDB / JSON cache by score, status, or company. |
| **`find_hr_contacts`** | `company_name` (str), `generate_email_permutations` (bool) | Finds recruiters, talent acquisition leads, and hiring managers from the HR database. Optionally generates corporate email permutations. |
| **`verify_email_contact`** | `email` (str) | Verifies email deliverability using DNS MX lookups, catch-all domain detection, and SMTP validation. |
| **`generate_application_docs`**| `company_name` (str), `job_title` (str), `job_description` (str) | Generates tailored resume (DOCX + PDF) and cover letter (DOCX + PDF) into `outputs/<Company>_<Role>/`. |
| **`log_outreach`** | `job_reference` (str), `recipient` (str), `channel` (str), `subject` (str), `body` (str), `prevent_duplicates` (bool) | Logs outreach message to MongoDB audit history, updates job status, and safeguards against duplicate sends. |
| **`check_inbox_replies`** | `lookback_hours` (int), `limit` (int) | Inspects the configured IMAP inbox for incoming recruiter replies, rejections, or interview invitations. |
| **`get_profile_summary`** | *None* | Retrieves candidate contact info, target roles, preferred locations, and master resume status. |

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
4. Auto-registers `job-hunt-agent` into **Antigravity v2 (`~/.gemini/config/mcp_config.json`)**, **Claude Desktop**, and **Cursor (`.cursor/mcp.json`)**.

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
2. You will see **`job-hunt-agent`** listed with all 8 tools registered and ready for model invocation.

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
