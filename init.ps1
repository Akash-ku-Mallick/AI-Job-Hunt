$ErrorActionPreference = "Stop"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "   AI Job Hunt Agent - Initialization    " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Initialize Python Backend
Write-Host "`n[1/3] Initializing Python Backend..." -ForegroundColor Yellow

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
Write-Host "`n[2/3] Initializing Next.js Frontend (Dashboard)..." -ForegroundColor Yellow

if (Test-Path "dashboard") {
    Push-Location dashboard
    Write-Host "Running npm install..."
    npm install
    Pop-Location
} else {
    Write-Host "Dashboard folder not found. Skipping frontend initialization." -ForegroundColor Red
}

# 3. Check browser-act CLI
Write-Host "`n[3/3] Checking browser-act CLI..." -ForegroundColor Yellow
$browserActInPath = Get-Command browser-act -ErrorAction SilentlyContinue
$browserActInLocalBin = Test-Path "$env:USERPROFILE\.local\bin\browser-act.exe"

if ($browserActInPath -or $browserActInLocalBin) {
    Write-Host "browser-act CLI detected successfully." -ForegroundColor Green
    & "$env:USERPROFILE\.local\bin\browser-act.exe" get-skills main 2>$null
} else {
    Write-Host "WARNING: browser-act CLI was not detected on your machine." -ForegroundColor Yellow
    Write-Host "Installing browser-act-cli via uv (Python 3.12 compatible)..." -ForegroundColor Yellow
    & .\venv\Scripts\uv.exe tool install browser-act-cli --python 3.12
    
    $installedInLocalBin = Test-Path "$env:USERPROFILE\.local\bin\browser-act.exe"
    $installedInPath = Get-Command browser-act -ErrorAction SilentlyContinue

    if (-not ($installedInPath -or $installedInLocalBin)) {
        Write-Host "uv install did not place binary in PATH, attempting fallback installation via npm..." -ForegroundColor Yellow
        npm install -g browser-act
        $installedInPath = Get-Command browser-act -ErrorAction SilentlyContinue
    }

    if ($installedInPath -or $installedInLocalBin) {
        Write-Host "browser-act CLI installed successfully!" -ForegroundColor Green
    } else {
        Write-Host "Could not auto-install browser-act. If using scraper features, please run:" -ForegroundColor Red
        Write-Host "  .\venv\Scripts\uv.exe tool install browser-act-cli --python 3.12   OR   npm install -g browser-act" -ForegroundColor Yellow
    }
}

Write-Host "`n=========================================" -ForegroundColor Cyan
Write-Host " Initialization Complete! " -ForegroundColor Green
Write-Host "To start the frontend, run: cd dashboard && npm run dev"
Write-Host "To run the backend pipeline, activate venv and run main.py"
Write-Host "=========================================" -ForegroundColor Cyan
