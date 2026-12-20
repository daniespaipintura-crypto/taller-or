@echo off
rem Arranca la app del taller y la vuelve a abrir si se cierra (por una actualización o un fallo).
cd /d "%~dp0.."
set NODE_ENV=production
set PORT=3000
set RECARGA=1
set "DIR_DATOS=%~dp0..\datos"
set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" set NODE=node
if not exist datos mkdir datos
:bucle
for %%A in (datos\registro.txt) do if %%~zA GTR 5000000 del datos\registro.txt
"%NODE%" --disable-warning=ExperimentalWarning server.js >> datos\registro.txt 2>&1
timeout /t 3 /nobreak >nul
goto bucle
