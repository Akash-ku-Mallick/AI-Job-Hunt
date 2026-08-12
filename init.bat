@echo off
setlocal enabledelayedexpansion

echo =========================================
echo    AI Job Hunt Agent - Initialization    
echo =========================================

echo.
echo [1/2] Initializing Python Backend...
if not exist "venv\" (
    echo Creating Python virtual environment...
    python -m venv venv
) else (
    echo Virtual environment already exists.
)

echo Activating virtual environment and installing requirements...
call venv\Scripts\python.exe -m pip install --upgrade pip
call venv\Scripts\python.exe -m pip install -r requirements.txt

echo.
echo [2/2] Initializing Next.js Frontend (Dashboard)...
if exist "dashboard\" (
    cd dashboard
    echo Running npm install...
    call npm install
    cd ..
) else (
    echo Dashboard folder not found. Skipping frontend initialization.
)

echo.
echo [3/3] Checking browser-act CLI...
where browser-act >nul 2>nul
if %errorlevel% equ 0 (
    echo browser-act CLI found in system PATH.
) else if exist "%USERPROFILE%\.local\bin\browser-act.exe" (
    echo browser-act CLI found in %USERPROFILE%\.local\bin\
) else (
    echo WARNING: browser-act CLI was not detected.
    echo If using scraper features, ensure browser-act is installed or set BROWSER_ACT_PATH environment variable.
)

echo.
echo =========================================
echo  Initialization Complete! 
echo To start the frontend, run: cd dashboard ^&^& npm run dev
echo To run the backend pipeline, activate venv and run main.py
echo =========================================
