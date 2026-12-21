@echo off
chcp 65001 >nul
title Actualizar la app del taller
rem La parte de PowerShell está al final de este mismo archivo, tras la marca.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(Get-Content -LiteralPath '%~f0' -Raw -Encoding UTF8) -split '#=== POWERSHELL ===#'; Invoke-Expression $s[2]"
if errorlevel 1 (
  echo.
  echo  No se ha podido actualizar. Haz una foto de esta ventana y envíasela a Claude.
)
echo.
pause
exit /b
#=== POWERSHELL ===#
$ErrorActionPreference = 'Stop'
function Ok($p) { $p -and (Test-Path (Join-Path $p 'server.js')) -and (Test-Path (Join-Path $p 'public\app.js')) }
$cand = @()
# 1) La que arranca con Windows
$vbs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\App del taller.vbs'
if (Test-Path $vbs) { $m = [regex]::Match((Get-Content $vbs -Raw), '"+([^"]+)\\windows\\arrancar\.bat'); if ($m.Success) { $cand += $m.Groups[1].Value } }
# 2) La que está funcionando ahora
Get-CimInstance Win32_Process -Filter "name='cmd.exe'" | Where-Object { $_.CommandLine -like '*arrancar.bat*' } | ForEach-Object {
  $m = [regex]::Match($_.CommandLine, '"?([^"]+)\\windows\\arrancar\.bat'); if ($m.Success) { $cand += $m.Groups[1].Value } }
# 3) Cualquier carpeta con la app en las carpetas habituales
$raices = @((Join-Path $env:USERPROFILE 'Documents'), (Join-Path $env:USERPROFILE 'Documentos'), (Join-Path $env:USERPROFILE 'Downloads'), (Join-Path $env:USERPROFILE 'Desktop'), (Join-Path $env:USERPROFILE 'Escritorio'), $env:OneDrive) | Where-Object { $_ -and (Test-Path $_) }
foreach ($r in $raices) { Get-ChildItem $r -Filter server.js -Recurse -Depth 3 -ErrorAction SilentlyContinue | ForEach-Object { $cand += $_.DirectoryName } }
$cand = $cand | ForEach-Object { try { (Resolve-Path $_).Path } catch {} } | Where-Object { Ok $_ } | Select-Object -Unique
if (-not $cand) { Write-Host ' No encuentro la carpeta de la app (TallerApp) en este ordenador.'; exit 1 }
# La buena es la que tiene la base de datos usada más recientemente
$app = $cand | Sort-Object { $d = Join-Path $_ 'datos'; if (Test-Path $d) { (Get-ChildItem $d -Filter 'taller.db*' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime } else { [datetime]::MinValue } } -Descending | Select-Object -First 1
Write-Host ' Carpetas de la app encontradas:'; $cand | ForEach-Object { Write-Host ('   ' + $_) }
Write-Host (' Se actualiza: ' + $app); Write-Host ''
$t = Join-Path $env:TEMP ('taller-' + [guid]::NewGuid()); New-Item -ItemType Directory $t | Out-Null
Write-Host ' Descargando la última versión...'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest 'https://github.com/daniespaipintura-crypto/taller-or/archive/refs/heads/main.zip' -OutFile (Join-Path $t 'a.zip') -UseBasicParsing
Expand-Archive (Join-Path $t 'a.zip') $t
$o = Get-ChildItem $t -Directory | Select-Object -First 1
foreach ($d in 'public', 'windows') { Copy-Item (Join-Path $o.FullName $d) $app -Recurse -Force }
foreach ($f in 'package.json', 'LEEME.md', 'server.js') { Copy-Item (Join-Path $o.FullName $f) $app -Force }
Remove-Item $t -Recurse -Force
# Que vuelva a arrancar sola con Windows desde esta carpeta
$bat = Join-Path $app 'windows\arrancar.bat'
Set-Content -LiteralPath $vbs -Encoding ASCII -Value ('CreateObject("WScript.Shell").Run """' + $bat + '""", 0, False')
Write-Host ' Reiniciando la app...'
Get-CimInstance Win32_Process -Filter "name='node.exe'" | Where-Object { $_.CommandLine -like '*server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Get-CimInstance Win32_Process -Filter "name='cmd.exe'" | Where-Object { $_.CommandLine -like '*arrancar.bat*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-Process wscript.exe -ArgumentList ('"' + $vbs + '"')
Start-Sleep 8
try { $r = Invoke-WebRequest 'http://localhost:3000/salud' -UseBasicParsing -TimeoutSec 5; $vivo = $r.Content -eq 'ok' } catch { $vivo = $false }
$v = (Select-String -LiteralPath (Join-Path $app 'public\app.js') -Pattern "const VERSION = '([^']+)'").Matches[0].Groups[1].Value
Write-Host ''
if ($vivo) { Write-Host (' Listo. Versión instalada: ' + $v + '. La app está funcionando.') } else { Write-Host (' Versión ' + $v + ' copiada, pero la app no responde todavía. Espera un minuto y comprueba en el móvil.') }
