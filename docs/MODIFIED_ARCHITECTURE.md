> **Historical Note:** This document describes the original single-script CLI prototype (`main.py` + Ollama + Google Sheets). For the current full-stack platform (Next.js 16 Dashboard, `admin.*` Console, MongoDB, Email Thread Watcher, Campaigns, and Autonomous Worker), see [README.md](../README.md), [PROJECT_DETAILS.md](../PROJECT_DETAILS.md), and [EMAIL_TRACKING_AND_ADMIN.md](EMAIL_TRACKING_AND_ADMIN.md).

# Frontend-Job-Hunt-Agent Architecture

## System Overview
The **Frontend-Job-Hunt-Agent** is an automated pipeline designed to read your master CV, parse target frontend job descriptions, evaluate match fit, generate tailored CVs and cover letters via LLM, and log the tracking data to a Google Sheet.

The application follows a procedural batch-processing architecture, orchestrated through a single main loop, specifically optimized for Frontend and Fullstack (MERN) roles.

## Core Components

### 1. Orchestrator (`main.py`)
This is the entry point of the application. Its responsibilities include:
- Extracting raw text from your master CV PDF (`my_resume.pdf`) using `pypdf`.
- Loading job listings from a predefined JSON file (`frontend_jobs.json`).
- Iterating over each job listing to process applications.
- Managing folder structures under `outputs/` using sanitized names (e.g., `outputs/Company_Job_Title`).
- Calling the Google Sheets API via `gspread` to record application details.
- Skipping processing for jobs where tailored files already exist.

### 2. LLM Integration
This module handles all communication with the local **Ollama 3.2** LLM instance. It enforces strict output formats (JSON) and contains three primary functions corresponding to distinct agent capabilities:
- **`get_match_score`**: Analyzes the original CV against the target job description to compute a match score, acceptance probability, and interview preparation topics.
- **`generate_tailored_cv`**: Instructs the LLM to rewrite and reorder CV components (summary, skills, bullets). For example, if applying to a React Native role, Ollama 3.2 will emphasize your Socket.io and mobile experience over generic web skills, while strictly preventing factual fabrications.
- **`generate_cover_letter`**: Instructs the LLM to write a professional 3-4 paragraph cover letter. It seamlessly aligns your real-world achievements (like leading a team to deliver 8+ production MERN apps) with the job's core responsibilities.

### 3. Document Generation (`doc_generator.py`)
This module is responsible for converting the structured JSON objects returned by the LLM into styled, printable documents.
- **Word Documents (.docx)**: Uses `python-docx` to generate fully editable, nicely formatted CVs and Cover Letters.
- **PDF Documents (.pdf)**: Uses `reportlab` to render fixed-layout, print-ready documents with professional spacing and colors.

## Data Flow Pipeline

1. **Input Stage**
   - `my_resume.pdf` is read into memory as plain text.
   - `frontend_jobs.json` is parsed into a list of dictionaries (Title, Company, Location, Description).
2. **Processing Loop (Per Job)**
   - **Evaluation**: The CV and job description are sent to the LLM to assess fit. Results are printed to the console.
   - **Generation**: If outputs don't already exist for this role, the LLM is queried to generate tailored JSON data for the CV and cover letter.
   - **Compilation**: The JSON structures are passed to the document generators, writing `.docx` and `.pdf` files to disk.
   - **Logging**: Application metrics (Score, Prep Topics, Date) are appended to a remote Google Sheet.
3. **Summary Stage**
   - After the loop finishes, the orchestrator outputs a tabular report to the console summarizing all job evaluations, highlighting the best matches.

## Error Handling & Idempotency
- **Cost Savings (Idempotency)**: The orchestrator checks if the tailored files already exist in the output directory. If they do, it skips the expensive LLM token generation step.
- **Fallback Payloads**: If an Ollama API call fails or times out, the client gracefully catches the exception and returns structurally valid placeholder JSON, preventing the script from crashing.
- **Resilient Logging**: If the Google Sheets API fails (e.g., rate limits or expired credentials), the error is logged to `sys.stderr`, and the pipeline proceeds with generating local files.