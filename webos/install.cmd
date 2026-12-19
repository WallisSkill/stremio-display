@echo off
setlocal
if "%~1"=="" (echo Usage: install.cmd ^<TV IP address^> & exit /b 1)
cd /d "%~dp0"
set "BIN=%~dp0node_modules\.bin"
call "%BIN%\ares-setup-device.cmd" --remove wistv-lg >nul 2>&1
call "%BIN%\ares-setup-device.cmd" --add wistv-lg -i "host=%~1" -i "port=9922" -i "username=prisoner" || exit /b 1
echo Type the Passphrase shown in the Developer Mode app on the TV.
call "%BIN%\ares-novacom.cmd" --getkey -d wistv-lg || exit /b 1
for %%f in (out\*.ipk) do call "%BIN%\ares-install.cmd" -d wistv-lg "%%f" || exit /b 1
call "%BIN%\ares-launch.cmd" -d wistv-lg tv.wis.film
