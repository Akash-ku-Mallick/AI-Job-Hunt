$ErrorActionPreference = "Stop"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "   AI Job Hunt Agent - Standalone MCP Initializer " -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

$PythonExe = "..\venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
    $PythonExe = "python"
}

Write-Host "[*] Executing init_mcp.py using $PythonExe..." -ForegroundColor Yellow
& $PythonExe init_mcp.py $args

Write-Host "`n[+] MCP Initialization finished successfully!" -ForegroundColor Green
