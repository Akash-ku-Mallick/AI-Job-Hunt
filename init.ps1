$ErrorActionPreference = "Stop"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "   AI Job Hunt Agent - Initialization    " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Initialize Python Backend
Write-Host "`n[1/4] Initializing Python Backend..." -ForegroundColor Yellow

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
Write-Host "`n[2/4] Initializing Next.js Frontend (Dashboard)..." -ForegroundColor Yellow

if (Test-Path "dashboard") {
    Push-Location dashboard
    Write-Host "Running npm install..."
    npm install
    Pop-Location
} else {
    Write-Host "Dashboard folder not found. Skipping frontend initialization." -ForegroundColor Red
}

# 3. Check browser-act CLI
Write-Host "`n[3/4] Checking browser-act CLI..." -ForegroundColor Yellow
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

# 4. Check & Setup Ollama Local AI
Write-Host "`n[4/4] Checking & Setting up Ollama Local AI..." -ForegroundColor Yellow
$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue

if (-not $ollamaCmd) {
    Write-Host "Ollama was not detected in PATH. Checking via winget..." -ForegroundColor Yellow
    $wingetCmd = Get-Command winget -ErrorAction SilentlyContinue
    if ($wingetCmd) {
        try {
            Write-Host "Attempting auto-install of Ollama via winget..." -ForegroundColor Cyan
            winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements
            $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
            $ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
        } catch {
            Write-Host "Winget install attempt completed." -ForegroundColor Yellow
        }
    }
}

if ($ollamaCmd) {
    Write-Host "Ollama CLI detected successfully." -ForegroundColor Green
    $models = ollama list 2>$null | Out-String
    if ($models -like "*llama3.2*") {
        Write-Host "Target model 'llama3.2' is already installed and ready!" -ForegroundColor Green
    } else {
        Write-Host "Downloading target model 'llama3.2' (this may take a few minutes)..." -ForegroundColor Cyan
        ollama pull llama3.2
        Write-Host "Model 'llama3.2' successfully pulled!" -ForegroundColor Green
    }
} else {
    Write-Host "Ollama is not installed or not yet in PATH." -ForegroundColor Yellow
    Write-Host "To use local AI offline: Download Ollama from https://ollama.com and run 'ollama run llama3.2'" -ForegroundColor Cyan
    Write-Host "(Alternatively, configure GROQ_API_KEY in .env to use cloud AI with zero local installation)." -ForegroundColor Cyan
}

Write-Host "`n=========================================" -ForegroundColor Cyan
Write-Host " Initialization Complete! " -ForegroundColor Green
Write-Host "To start the frontend, run: .\dev.ps1 or .\dev.bat"
Write-Host "To run the backend pipeline, activate venv and run main.py"
Write-Host "=========================================" -ForegroundColor Cyan
