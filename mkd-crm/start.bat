@echo off
chcp 65001 >nul
title MKD PRO
cd /d "%~dp0"

if not exist backend\venv\Scripts\activate.bat (
    echo [ERROR] Application is not installed. Run install.bat first.
    pause
    exit /b 1
)

echo Starting MKD PRO...
call backend\venv\Scripts\activate.bat
start "" cmd /c "timeout /t 4 /nobreak >nul & start http://127.0.0.1:8000"
backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
echo.
echo Application stopped. Your data is saved in the database folder.
pause
