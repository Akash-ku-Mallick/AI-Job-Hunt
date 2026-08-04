$ErrorActionPreference = "Stop"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "   AI Job Hunt Agent - Initialization    " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Initialize Python Backend
Write-Host "`n[1/2] Initializing Python Backend..." -ForegroundColor Yellow

if (-Not (Test-Path "venv")) {
    Write-Host "Creating Python virtual environment..."
    python -m venv venv
} else {
    Write-Host "Virtual environment already exists."
}

Write-Host "Activating virtual environment and installing requirements..."
# Activate venv and install
& .\venv\Scripts\python.exe -m pip install --upgrade pip
& .\venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Initialize Next.js Frontend
Write-Host "`n[2/2] Initializing Next.js Frontend (Dashboard)..." -ForegroundColor Yellow

if (Test-Path "dashboard") {
    Push-Location dashboard
    Write-Host "Running npm install..."
    npm install
    Pop-Location
} else {
    Write-Host "Dashboard folder not found. Skipping frontend initialization." -ForegroundColor Red
}

Write-Host "`n=========================================" -ForegroundColor Cyan
Write-Host " Initialization Complete! " -ForegroundColor Green
Write-Host "To start the frontend, run: cd dashboard && npm run dev"
Write-Host "To run the backend pipeline, activate venv and run main.py"
Write-Host "=========================================" -ForegroundColor Cyan
