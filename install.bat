@echo off
chcp 65001 >nul
echo ============================================
echo   МКД ПРО — первоначальная установка
echo ============================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] Python не найден. Установите Python 3.10+ с python.org
  echo При установке отметьте галочку "Add Python to PATH".
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] Node.js не найден. Установите LTS-версию с nodejs.org
  pause
  exit /b 1
)

echo [1/4] Создание виртуального окружения Python...
if not exist backend\venv (
  python -m venv backend\venv
)

echo [2/4] Установка зависимостей backend...
call backend\venv\Scripts\activate.bat
pip install -r backend\requirements.txt

echo [3/4] Установка зависимостей frontend...
cd frontend
call npm install

echo [4/4] Сборка frontend...
call npm run build
cd ..

echo.
echo ============================================
echo   Установка завершена успешно!
echo   Запускайте приложение через start.bat
echo ============================================
pause
