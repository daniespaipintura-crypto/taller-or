@echo off
chcp 65001 >nul
title Instalar la app del taller
cd /d "%~dp0.."
echo.
echo  === Instalar la app del taller ===
echo.
if exist "%ProgramFiles%\nodejs\node.exe" (
  echo  [1/4] Node.js ya está instalado.
) else (
  echo  [1/4] Instalando Node.js. Si Windows pregunta, pulsa "Sí".
  winget install -e --id OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements
  if not exist "%ProgramFiles%\nodejs\node.exe" (
    echo.
    echo  No se ha podido instalar Node.js. Descárgalo de https://nodejs.org ^(versión LTS^) y vuelve a abrir este archivo.
    pause
    exit /b 1
  )
)
echo  [2/4] Haciendo que la app arranque sola al encender el PC...
set "INICIO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\App del taller.vbs"
> "%INICIO%" echo CreateObject("WScript.Shell").Run """%~dp0arrancar.bat""", 0, False
echo  [3/4] Evitando que el PC se suspenda mientras está enchufado...
powercfg /change standby-timeout-ac 0 >nul 2>&1
powercfg /change hibernate-timeout-ac 0 >nul 2>&1
echo  [4/4] Arrancando la app...
taskkill /f /im node.exe >nul 2>&1
wscript "%INICIO%"
timeout /t 6 /nobreak >nul
echo.
findstr /c:"digo inicial" datos\registro.txt 2>nul
echo.
echo  Listo. Abre http://localhost:3000 en el navegador de este PC.
echo  La primera vez te pedirá el código inicial que aparece arriba para crear el perfil maestro.
echo.
start "" http://localhost:3000
pause
