@echo off
setlocal enabledelayedexpansion

echo =========================================
echo    AI Job Hunt Agent - Initialization    
echo =========================================

echo.
echo [1/4] Initializing Python Backend...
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
echo [2/4] Initializing Next.js Frontend (Dashboard)...
if exist "dashboard\" (
    cd dashboard
    echo Running npm install...
    call npm install
    cd ..
) else (
    echo Dashboard folder not found. Skipping frontend initialization.
)

echo.
echo [3/4] Checking browser-act CLI...

where browser-act >nul 2>nul
if %errorlevel% equ 0 (
    echo browser-act CLI found in system PATH.
    call browser-act get-skills main >nul 2>nul
    goto CHECK_OLLAMA
)

if exist "%USERPROFILE%\.local\bin\browser-act.exe" (
    echo browser-act CLI found in %USERPROFILE%\.local\bin
    call "%USERPROFILE%\.local\bin\browser-act.exe" get-skills main >nul 2>nul
    goto CHECK_OLLAMA
)

echo WARNING: browser-act CLI was not detected on your machine.
echo Installing browser-act-cli via uv (Python 3.12 compatible)...
call venv\Scripts\uv.exe tool install browser-act-cli --python 3.12

if exist "%USERPROFILE%\.local\bin\browser-act.exe" (
    echo browser-act CLI installed successfully!
    goto CHECK_OLLAMA
)

where browser-act >nul 2>nul
if %errorlevel% equ 0 (
    echo browser-act CLI installed successfully!
    goto CHECK_OLLAMA
)

echo Attempting fallback installation via npm...
call npm install -g browser-act
where browser-act >nul 2>nul
if %errorlevel% equ 0 (
    echo browser-act CLI installed successfully via npm!
    goto CHECK_OLLAMA
)

echo Could not auto-install browser-act. If using scraper features, please run:
echo   venv\Scripts\uv.exe tool install browser-act-cli --python 3.12   OR   npm install -g browser-act

:CHECK_OLLAMA
echo.
echo [4/4] Checking Ollama Local AI...

where ollama >nul 2>nul
if %errorlevel% equ 0 (
    echo Ollama detected on system.
    ollama list 2>nul | findstr /i "llama3.2" >nul
    if %errorlevel% equ 0 (
        echo Target model 'llama3.2' is already downloaded and ready!
    ) else (
        echo Downloading target local model 'llama3.2'...
        call ollama pull llama3.2
        echo Model 'llama3.2' successfully pulled!
    )
    goto COMPLETE
)

echo WARNING: Ollama was not detected in system PATH.
where winget >nul 2>nul
if %errorlevel% equ 0 (
    echo Attempting auto-install of Ollama via winget...
    winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements
    where ollama >nul 2>nul
    if %errorlevel% equ 0 (
        echo Ollama installed successfully! Pulling llama3.2...
        call ollama pull llama3.2
        goto COMPLETE
    )
)

echo To use local offline AI:
echo 1. Download Ollama from: https://ollama.com
echo 2. Run: ollama run llama3.2
echo (Or configure GROQ_API_KEY in .env to use cloud AI with zero installation).

:COMPLETE
echo.
echo =========================================
echo  Initialization Complete! 
echo To start the frontend, run: .\dev.bat or .\dev.ps1
echo To run the backend pipeline, activate venv and run main.py
echo =========================================
