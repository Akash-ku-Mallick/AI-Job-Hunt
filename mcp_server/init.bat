@echo off
setlocal enabledelayedexpansion

echo ==================================================
echo   AI Job Hunt Agent - Standalone MCP Initializer
echo ==================================================

cd /d "%~dp0"

:: 1. Check if root virtualenv exists, else try python
set PYTHON_EXE=..\venv\Scripts\python.exe
if not exist "!PYTHON_EXE!" (
    set PYTHON_EXE=python
)

echo [*] Launching automated MCP configuration...
"!PYTHON_EXE!" init_mcp.py %*

echo.
pause
