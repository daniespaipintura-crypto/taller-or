@echo off
chcp 65001 >nul
title Quitar la app del taller de este ordenador
echo.
echo  Esto para la app y hace que deje de arrancar al encender este ordenador.
echo  Los datos de la carpeta TallerApp\datos NO se borran.
echo.
pause
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\App del taller.vbs" >nul 2>&1
wmic process where "name='cmd.exe' and commandline like '%%arrancar.bat%%'" call terminate >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='cmd.exe'\" | Where-Object { $_.CommandLine -like '*arrancar.bat*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -like '*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>&1
echo.
echo  Hecho. La app ya no funciona en este ordenador.
echo.
pause
