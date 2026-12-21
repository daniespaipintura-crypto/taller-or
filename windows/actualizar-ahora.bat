@echo off
chcp 65001 >nul
title Actualizar la app del taller
rem Descarga la última versión de GitHub y la copia sobre la app. No toca la carpeta datos.
set "APP=%~dp0.."
if not exist "%APP%\server.js" set "APP=%USERPROFILE%\Documents\TallerApp"
if not exist "%APP%\server.js" set "APP=%USERPROFILE%\Documentos\TallerApp"
if not exist "%APP%\server.js" (
  echo.
  echo  No encuentro la carpeta TallerApp en Documentos. Avisa a Claude.
  pause
  exit /b 1
)
echo.
echo  Actualizando la app en: %APP%
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$t=Join-Path $env:TEMP ('taller-'+[guid]::NewGuid());" ^
  "New-Item -ItemType Directory $t | Out-Null;" ^
  "Invoke-WebRequest 'https://github.com/daniespaipintura-crypto/taller-or/archive/refs/heads/main.zip' -OutFile (Join-Path $t 'a.zip') -UseBasicParsing;" ^
  "Expand-Archive (Join-Path $t 'a.zip') $t;" ^
  "$o=Get-ChildItem $t -Directory | Select-Object -First 1;" ^
  "foreach($d in 'public','windows'){ Copy-Item (Join-Path $o.FullName $d) $env:APP -Recurse -Force };" ^
  "foreach($f in 'package.json','LEEME.md'){ Copy-Item (Join-Path $o.FullName $f) $env:APP -Force };" ^
  "Start-Sleep 1; Copy-Item (Join-Path $o.FullName 'server.js') $env:APP -Force;" ^
  "Remove-Item $t -Recurse -Force;" ^
  "Write-Host ' Listo. La app se reinicia sola en unos segundos.'"
if errorlevel 1 (
  echo.
  echo  No se ha podido actualizar. Comprueba la conexión a internet o avisa a Claude.
)
echo.
pause
