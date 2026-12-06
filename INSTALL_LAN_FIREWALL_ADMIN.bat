@echo off
setlocal
echo Adding RioX inbound firewall rules for PRIVATE networks only...
netsh advfirewall firewall delete rule name="RioX Terminal LAN Frontend" >nul 2>&1
netsh advfirewall firewall delete rule name="RioX Terminal LAN Backend" >nul 2>&1
netsh advfirewall firewall add rule name="RioX Terminal LAN Frontend" dir=in action=allow protocol=TCP localport=3000 profile=private
if errorlevel 1 goto failed
netsh advfirewall firewall add rule name="RioX Terminal LAN Backend" dir=in action=allow protocol=TCP localport=8000 profile=private
if errorlevel 1 goto failed
echo.
echo Done. RioX ports 3000 and 8000 are allowed on Private networks only.
echo Do not change these rules to Public profile and do not port-forward these ports.
pause
exit /b 0
:failed
echo.
echo Failed. Right-click this file and choose Run as administrator.
pause
exit /b 1
