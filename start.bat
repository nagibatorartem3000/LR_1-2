@echo off
echo ============================================
echo   MKD CRM - starting (first run may take 5-15 min)
echo ============================================

cd /d "%~dp0"

rem ---------- 1. Python venv ----------
if not exist backend\venv\Scripts\python.exe (
  where python >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] Python not found. Install Python 3.10+ from python.org
    echo and check the box "Add Python to PATH".
    pause
    exit /b 1
  )
  echo [1/4] Creating Python environment...
  python -m venv backend\venv
  if errorlevel 1 (
    echo [ERROR] Failed to create venv.
    pause
    exit /b 1
  )
)

rem ---------- 2. Backend dependencies ----------
backend\venv\Scripts\python.exe -m pip show fastapi >nul 2>nul
if errorlevel 1 (
  echo [2/4] Installing backend dependencies...
  backend\venv\Scripts\python.exe -m pip install --upgrade pip
  backend\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
  if errorlevel 1 (
    echo [ERROR] pip install failed. Check internet connection.
    pause
    exit /b 1
  )
)

rem ---------- 3. Frontend build ----------
if not exist frontend\dist\index.html (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] Node.js not found. Install LTS version from nodejs.org
    pause
    exit /b 1
  )
  if not exist frontend\node_modules (
    echo [3/4] Installing frontend dependencies...
    cd frontend
    call npm install
    if errorlevel 1 (
      echo [ERROR] npm install failed. Check internet connection.
      cd ..
      pause
      exit /b 1
    )
    cd ..
  )
  echo [4/4] Building frontend...
  cd frontend
  call npm run build
  if errorlevel 1 (
    echo [ERROR] npm build failed. Send a screenshot of this window.
    cd ..
    pause
    exit /b 1
  )
  cd ..
)

rem ---------- 4. Start ----------
start "MKD CRM Backend" /min backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

timeout /t 4 /nobreak >nul
start http://127.0.0.1:8000

echo Application started: http://127.0.0.1:8000
echo Data is saved automatically in database\mkd.db
echo To stop: close the small black server window.
pause
