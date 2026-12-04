@echo off
rem Rebuild frontend after updates
cd /d "%~dp0frontend"
call npm run build
echo Done. Restart start.bat to apply changes.
pause
