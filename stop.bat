@echo off
rem ASCII-only on purpose: batch files with Cyrillic break cmd parsing
echo Stopping MKD CRM...
wmic process where "commandline like '%%uvicorn%%app.main%%' and name='python.exe'" call terminate >nul 2>nul
echo Done. All data is saved in databasemkd.db
pause
