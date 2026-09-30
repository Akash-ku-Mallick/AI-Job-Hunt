@echo off
REM Starts the job-hunt automation worker in this window (Ctrl+C to stop).
REM Extra arguments are passed through, e.g.:  start_automation_worker.bat --once --dry-run
setlocal
cd /d "%~dp0.."
set PYTHONIOENCODING=utf-8
if exist "venv\Scripts\python.exe" (
    "venv\Scripts\python.exe" -u automation_worker.py %*
) else (
    python -u automation_worker.py %*
)
endlocal
