@echo off
chcp 65001 >nul
title Actualizar la app del taller
rem Descarga la última versión de GitHub y la copia en la carpeta de la app que arranca con Windows.
rem No toca la carpeta datos. Al final reinicia la app.
set "INICIO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\App del taller.vbs"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$app=$null;" ^
  "if(Test-Path $env:INICIO){ $m=[regex]::Match((Get-Content $env:INICIO -Raw),'\x22+([^\x22]+)\\windows\\arrancar\.bat'); if($m.Success){ $app=$m.Groups[1].Value } };" ^
  "if(-not $app -or -not (Test-Path (Join-Path $app 'server.js'))){ Write-Host ' No encuentro la app que arranca con Windows. Avisa a Claude.'; exit 1 };" ^
  "Write-Host (' Carpeta de la app: '+$app); Write-Host '';" ^
  "$t=Join-Path $env:TEMP ('taller-'+[guid]::NewGuid());" ^
  "New-Item -ItemType Directory $t | Out-Null;" ^
  "Write-Host ' Descargando la última versión...';" ^
  "Invoke-WebRequest 'https://github.com/daniespaipintura-crypto/taller-or/archive/refs/heads/main.zip' -OutFile (Join-Path $t 'a.zip') -UseBasicParsing;" ^
  "Expand-Archive (Join-Path $t 'a.zip') $t;" ^
  "$o=Get-ChildItem $t -Directory | Select-Object -First 1;" ^
  "foreach($d in 'public','windows'){ Copy-Item (Join-Path $o.FullName $d) $app -Recurse -Force };" ^
  "foreach($f in 'package.json','LEEME.md','server.js'){ Copy-Item (Join-Path $o.FullName $f) $app -Force };" ^
  "Remove-Item $t -Recurse -Force;" ^
  "Write-Host ' Reiniciando la app...';" ^
  "Get-CimInstance Win32_Process -Filter 'name=''node.exe''' | Where-Object { $_.CommandLine -like '*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force };" ^
  "Start-Sleep 6;" ^
  "$v=(Select-String -Path (Join-Path $app 'public\app.js') -Pattern 'const VERSION = ''([^'']+)''').Matches[0].Groups[1].Value;" ^
  "Write-Host ''; Write-Host (' Listo. Versión instalada: '+$v)"
if errorlevel 1 (
  echo.
  echo  No se ha podido actualizar. Haz una foto de esta ventana y envíasela a Claude.
)
echo.
pause
