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

rem ---------- 3. Frontend install ----------
if not exist frontend\node_modules (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [ERROR] Node.js not found. Install LTS version from nodejs.org
    pause
    exit /b 1
  )
  echo [3/4] Installing frontend dependencies...
  cd frontend
  if exist package-lock.json del /f /q package-lock.json
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo npm install failed. Cleaning and retrying...
    rd /s /q node_modules
    call npm install --no-audit --no-fund
    if errorlevel 1 (
      echo [ERROR] npm install failed twice. Check internet connection.
      cd ..
      pause
      exit /b 1
    )
  )
  cd ..
)

rem ---------- 4. Frontend build ----------
if not exist frontend\dist\index.html (
  echo [4/4] Building frontend...
  cd frontend
  call npm run build
  if errorlevel 1 (
    echo Build failed. Cleaning npm cache, node_modules and retrying once...
    rd /s /q node_modules
    if exist package-lock.json del /f /q package-lock.json
    call npm cache clean --force
    call npm install --no-audit --no-fund
    if not exist node_modules\scheduler\package.json (
      echo [ERROR] Package scheduler is broken even after clean install.
      cd ..
      pause
      exit /b 1
    )
    call npm run build
    if errorlevel 1 (
      echo [ERROR] npm build failed again. Send a screenshot of this window.
      cd ..
      pause
      exit /b 1
    )
  )
  cd ..
)

rem ---------- 5. Start ----------
start "MKD CRM Backend" /min backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

timeout /t 4 /nobreak >nul
start http://127.0.0.1:8000

echo Application started: http://127.0.0.1:8000
echo Data is saved automatically in database\mkd.db
echo To stop: close the small black server window.
pause
