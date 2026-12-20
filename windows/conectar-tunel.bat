@echo off
chcp 65001 >nul
title Conectar la app del taller a internet
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs" & exit /b)
echo.
echo  === Conectar la app del taller a internet (Cloudflare) ===
echo.
set "CF="
for %%P in ("%ProgramFiles(x86)%\cloudflared\cloudflared.exe" "%ProgramFiles%\cloudflared\cloudflared.exe") do if exist %%P set "CF=%%~P"
if not defined CF (
  echo  [1/2] Instalando el programa de Cloudflare...
  winget install -e --id Cloudflare.cloudflared --silent --accept-source-agreements --accept-package-agreements
  for %%P in ("%ProgramFiles(x86)%\cloudflared\cloudflared.exe" "%ProgramFiles%\cloudflared\cloudflared.exe") do if exist %%P set "CF=%%~P"
)
if not defined CF (
  echo  No se ha podido instalar cloudflared. Avisa a Claude.
  pause
  exit /b 1
)
echo  [1/2] El programa de Cloudflare está instalado.
echo.
echo  [2/2] Pega aquí el token del túnel (o el comando entero que copia Cloudflare) y pulsa Intro.
echo        Para pegar, haz clic derecho dentro de esta ventana.
set /p TOKEN=  Token: 
"%CF%" service uninstall >nul 2>&1
rem Si se pega el comando entero de Cloudflare, nos quedamos con la última palabra: el token.
for %%T in (%TOKEN%) do set "TOKEN=%%T"
"%CF%" service install %TOKEN%
if errorlevel 1 (
  echo.
  echo  No se ha podido conectar. Comprueba que has pegado el token entero.
) else (
  echo.
  echo  Conectado. El túnel arrancará solo cada vez que se encienda el PC.
)
echo.
pause
