@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ===============================================================
echo              RIOX TERMINAL
echo ===============================================================
echo.

REM ---------------------------------------------------------------
REM Check Python
REM ---------------------------------------------------------------
where python >nul 2>&1
if errorlevel 1 (
  echo ERROR: Python was not found in PATH.
  echo Please install Python 3.11+ and enable "Add Python to PATH".
  echo.
  pause
  exit /b 1
)

REM ---------------------------------------------------------------
REM Create backend virtual environment automatically on first run
REM ---------------------------------------------------------------
if not exist "backend\.venv\Scripts\python.exe" (
  echo [1/4] Creating Python virtual environment...
  python -m venv "backend\.venv"
  if errorlevel 1 (
    echo.
    echo ERROR: Could not create the Python virtual environment.
    echo.
    pause
    exit /b 1
  )
  echo Virtual environment created.
  echo.
)

REM ---------------------------------------------------------------
REM Install/update backend packages automatically on first run
REM A marker prevents pip from running every time.
REM ---------------------------------------------------------------
if not exist "backend\.venv\.installed" (
  echo [2/4] Installing backend packages. This may take a few minutes...
  "backend\.venv\Scripts\python.exe" -m pip install --upgrade pip
  if errorlevel 1 (
    echo.
    echo ERROR: Could not upgrade pip.
    pause
    exit /b 1
  )
  "backend\.venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
  if errorlevel 1 (
    echo.
    echo ERROR: Backend package installation failed.
    echo Check your internet connection and run this launcher again.
    pause
    exit /b 1
  )
  type nul > "backend\.venv\.installed"
  echo Backend packages installed.
  echo.
)

REM ---------------------------------------------------------------
REM Install frontend packages automatically on first run
REM ---------------------------------------------------------------
if not exist "frontend\node_modules\lightweight-charts" (
  echo [3/4] Installing frontend packages. This may take a few minutes...
  cd /d "%~dp0frontend"
  call npm install
  if errorlevel 1 (
    echo.
    echo ERROR: npm install failed.
    echo Check your internet connection and run this launcher again.
    pause
    exit /b 1
  )
  cd /d "%~dp0"
  echo Frontend packages installed.
  echo.
)

REM ---------------------------------------------------------------
REM Start services
REM ---------------------------------------------------------------
echo [4/4] Starting RioX Terminal...
echo.

start "RioX Terminal - Backend" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000"

timeout /t 3 /nobreak >nul

start "RioX Terminal - Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev -- --hostname 0.0.0.0"

echo Waiting for Next.js to start...
timeout /t 8 /nobreak >nul
start "" "http://localhost:3000"

echo.
echo ===============================================================
echo RioX Terminal is starting with FULL PRIVATE LAN access.
echo.
echo Local:  http://localhost:3000
echo LAN:    http://YOUR-PC-LAN-IP:3000
echo.
echo To find your PC LAN IP, run IPCONFIG and use the IPv4 address
 echo of your Wi-Fi or Ethernet adapter (usually 192.168.x.x).
echo On first use, run INSTALL_LAN_FIREWALL_ADMIN.bat as Administrator.
echo Keep devices on the same trusted Wi-Fi/LAN. Do NOT port-forward these ports.
echo.
echo You can close this launcher window.
echo Keep the Backend and Frontend windows running while using it.
echo Use STOP_RIOX_TERMINAL.bat to stop both services.
echo ===============================================================
echo.
exit /b 0
