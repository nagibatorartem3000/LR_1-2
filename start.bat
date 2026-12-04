@echo off
chcp 65001 >nul
echo ============================================
echo   МКД ПРО — запуск приложения
echo ============================================

if not exist backend\venv (
  echo [ОШИБКА] Сначала запустите install.bat
  pause
  exit /b 1
)

cd /d "%~dp0"
start "MKD CRM Backend" /min backend\venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

timeout /t 3 /nobreak >nul
start http://127.0.0.1:8000

echo Приложение запущено: http://127.0.0.1:8000
echo Для остановки используйте stop.bat
echo (Не закрывайте окно сервера, пока работаете с программой)
pause
