@echo off
echo Stopping RioX Terminal...
taskkill /FI "WINDOWTITLE eq RioX Terminal - Backend" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq RioX Terminal - Frontend" /T /F >nul 2>&1
echo Done.
pause
