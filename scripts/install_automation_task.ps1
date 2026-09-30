<#
.SYNOPSIS
  Registers (or removes) the "JobHuntAutomationWorker" Windows Task Scheduler task.

.DESCRIPTION
  The task starts automation_worker.py with the repo's venv Python when you log on, restarts it
  on failure (3 retries, 1 minute apart), has no execution time limit, and runs only while you
  are logged on (the LinkedIn scraper drives a real browser, which needs your desktop session).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\install_automation_task.ps1
  powershell -ExecutionPolicy Bypass -File scripts\install_automation_task.ps1 -Uninstall
#>
param(
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$TaskName = "JobHuntAutomationWorker"
$RepoRoot = Split-Path -Parent $PSScriptRoot

if ($Uninstall) {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Removed scheduled task '$TaskName'."
    } else {
        Write-Host "Scheduled task '$TaskName' is not installed."
    }
    exit 0
}

$Python = Join-Path $RepoRoot "venv\Scripts\python.exe"
if (-not (Test-Path $Python)) {
    Write-Error "venv Python not found at $Python. Create the venv first (init.ps1)."
    exit 1
}
$Worker = Join-Path $RepoRoot "automation_worker.py"
$User = "$env:USERDOMAIN\$env:USERNAME"

$Action = New-ScheduledTaskAction -Execute $Python -Argument "-u `"$Worker`"" -WorkingDirectory $RepoRoot
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $User
$Settings = New-ScheduledTaskSettingsSet `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Seconds 0) `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew
# Interactive = runs only when the user is logged on, in their desktop session (no stored password)
$Principal = New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings `
    -Principal $Principal -Description "AI Job Hunt automation worker (automation_worker.py)" -Force | Out-Null

Write-Host "Registered scheduled task '$TaskName' for $User."
Write-Host "It starts at your next logon. Start it now with:  Start-ScheduledTask -TaskName $TaskName"
Write-Host "Logs: $RepoRoot\logs\automation_worker.log"
