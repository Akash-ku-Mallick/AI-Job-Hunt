@echo off
setlocal enabledelayedexpansion

echo =========================================
echo    AI Job Hunt Agent - Development Mode  
echo =========================================

if not exist "venv\" (
    echo Error: Virtual environment not found.
    echo Please run init.bat first to set up the project.
    exit /b 1
)

echo Activating Python virtual environment...
call venv\Scripts\activate.bat

echo Starting Next.js Development Server...
if exist "dashboard\" (
    cd dashboard
    call npm run dev
) else (
    echo Error: Dashboard folder not found.
    exit /b 1
)
