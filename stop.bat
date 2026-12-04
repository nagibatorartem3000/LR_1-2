@echo off
chcp 65001 >nul
echo Остановка МКД ПРО...
taskkill /f /im python.exe /fi "WINDOWTITLE eq MKD CRM Backend" >nul 2>nul
wmic process where "commandline like '%%uvicorn%%app.main%%' and name='python.exe'" call terminate >nul 2>nul
echo Готово. База данных сохранена.
pause
