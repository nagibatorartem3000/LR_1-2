@echo off
rem Fixed: no escape sequences, backslashes preserved literally
echo ============================================
echo   MKD CRM - installation
echo ============================================

cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python not found. Install Python 3.10+ from python.org
  echo and check the box "Add Python to PATH" during install.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install LTS version from nodejs.org
  pause
  exit /b 1
)

echo [1/4] Creating Python virtual environment...
if not exist backend\venv\Scripts\python.exe (
  python -m venv backend\venv
  if errorlevel 1 (
    echo [ERROR] Failed to create venv.
    pause
    exit /b 1
  )
)

echo [2/4] Installing backend dependencies...
call backend\venv\Scripts\activate.bat
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
if errorlevel 1 (
  echo [ERROR] pip install failed. Check internet connection.
  pause
  exit /b 1
)

echo [3/4] Installing frontend dependencies...
cd frontend
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed. Check internet connection.
  pause
  exit /b 1
)

echo [4/4] Building frontend...
call npm run build
if errorlevel 1 (
  echo [ERROR] npm build failed.
  pause
  exit /b 1
)
cd ..

echo.
echo ============================================
echo   Installation finished successfully!
echo   Run start.bat to launch the application.
echo ============================================
pause
