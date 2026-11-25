> **Historical Note:** This guide covers the legacy `main.py` CLI script only. For setting up the full Dashboard, Python workers, Email Watcher, and Admin Console (`npm run seed:admin`), see [README.md](../README.md).

# Frontend-Job-Hunt-Agent Usage Guide

Follow these steps to run the automated job hunting agent and generate tailored CVs and Cover Letters for your frontend applications.

## Prerequisites
- **Python 3.10+** installed.
- **Ollama 3.2** installed and running locally on your machine.
- Google Sheets API credentials (`client_secret.json` or `service_account.json`) if you want to enable logging.

## Step 1: Install Dependencies
Open your terminal in the project directory and install the required Python packages:
```bash
pip install -r requirements.txt
```

## Step 2: Prepare Input Files
1. **Your Resume**: Ensure your master resume is named `my_resume.pdf` and placed in the root directory.
2. **Target Jobs**: Add the job listings you want to apply for into the `frontend_jobs.json` file. Format them as a JSON array of objects containing `Title`, `Company`, `Location`, and `Description`.

## Step 3: Configure the Scripts
Before running the agent, you must update the codebase to match our new configuration:
- In `main.py`, ensure the input files point to `my_resume.pdf` and `frontend_jobs.json`.
- In `groq_client.py` (which we treat as the LLM integration module), ensure the API calls are routed to your local Ollama instance rather than Groq.

## Step 4: Run the Agent
Execute the orchestrator from your terminal:
```bash
python main.py
```

## Step 5: Review Outputs
- The agent will print a summary of your match scores to the terminal.
- Navigate to the `outputs/` folder. Inside, you will find sanitized folders for each job (e.g., `outputs/HealthTech_Innovations_Lead_Frontend_Engineer/`).
- Inside each folder, you will find your generated, tailored, and print-ready PDF and Word documents!
