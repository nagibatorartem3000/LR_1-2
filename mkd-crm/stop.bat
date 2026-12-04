@echo off
chcp 65001 >nul
echo Stopping MKD PRO...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :8000 ^| findstr LISTENING') do (
    taskkill /PID %%a /F >nul 2>nul
)
echo Done.
pause
