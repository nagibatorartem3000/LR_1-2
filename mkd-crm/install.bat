@echo off
chcp 65001 >nul
title MKD PRO - Installation
echo ============================================
echo   MKD PRO - first-time installation
echo ============================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python not found. Install Python 3.11+ from https://www.python.org/downloads/
    echo Be sure to check "Add Python to PATH" during installation.
    pause
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
)

echo [1/4] Creating Python virtual environment...
python -m venv backend\venv
if errorlevel 1 ( echo [ERROR] Failed to create venv & pause & exit /b 1 )

echo [2/4] Installing Python packages...
call backend\venv\Scripts\activate.bat
pip install --upgrade pip -q
pip install -r backend\requirements.txt -q
if errorlevel 1 ( echo [ERROR] Failed to install Python packages & pause & exit /b 1 )

echo [3/4] Installing frontend packages (this may take a few minutes)...
cd frontend
call npm install
if errorlevel 1 ( echo [ERROR] Failed to install frontend packages & pause & exit /b 1 )

echo [4/4] Building frontend...
call npm run build
if errorlevel 1 ( echo [ERROR] Failed to build frontend & pause & exit /b 1 )
cd ..

echo.
echo ============================================
echo   Installation finished successfully!
echo   Now run start.bat
echo ============================================
pause
