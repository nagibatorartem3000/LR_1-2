@echo off
echo ============================================
echo   MKD CRM - starting
echo ============================================

cd /d "%~dp0"

if not exist backend\venv\Scripts\python.exe (
  echo [ERROR] Run install.bat first.
  pause
  exit /b 1
)

if not exist frontend\dist\index.html (
  echo [ERROR] Frontend is not built. Run install.bat again and wait
  echo until it prints "Installation finished successfully!".
  start "MKD CRM Backend" /min backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
  echo Backend is running, but the web page cannot start.
  pause
  exit /b 1
)

start "MKD CRM Backend" /min backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

timeout /t 4 /nobreak >nul
start http://127.0.0.1:8000

echo Application started: http://127.0.0.1:8000
echo Data is saved automatically in database\mkd.db
echo Use stop.bat or close the server window to stop.
pause
