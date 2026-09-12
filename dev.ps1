$ErrorActionPreference = "Stop"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "   AI Job Hunt Agent - Development Mode  " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

if (-Not (Test-Path "venv")) {
    Write-Host "Error: Virtual environment not found." -ForegroundColor Red
    Write-Host "Please run init.ps1 first to set up the project." -ForegroundColor Yellow
    exit 1
}

Write-Host "Activating Python virtual environment..." -ForegroundColor Yellow
$env:VIRTUAL_ENV = "$PWD\venv"
$env:PATH = "$PWD\venv\Scripts;$env:PATH"

Write-Host "Scheduling browser launch at http://localhost:3000..." -ForegroundColor Cyan
Start-Job -ScriptBlock {
    Start-Sleep -Seconds 3
    Start-Process "http://localhost:3000"
} | Out-Null

Write-Host "Starting Next.js Development Server with Diagnostics..." -ForegroundColor Yellow
if (Test-Path "dashboard") {
    Push-Location dashboard
    npm run dev
    Pop-Location
} else {
    Write-Host "Error: Dashboard folder not found." -ForegroundColor Red
    exit 1
}
