@echo off
rem ASCII-only on purpose: batch files with Cyrillic break cmd parsing
echo ============================================
echo   MKD CRM - starting
echo ============================================

cd /d "%~dp0"

if not exist "backendenvScriptspython.exe" (
  echo [ERROR] Run install.bat first.
  pause
  exit /b 1
)

start "MKD CRM Backend" /min "backendenvScriptspython.exe" -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

timeout /t 4 /nobreak >nul
start http://127.0.0.1:8000

echo Application started: http://127.0.0.1:8000
echo Data is saved automatically in databasemkd.db
echo Use stop.bat or close the server window to stop.
pause
