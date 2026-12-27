@echo off
title SIGA-UEFP - Unidad Educativa Fiscal Portoviejo
cd /d "%~dp0"

:: Verificar si el servidor ya está corriendo en el puerto 4100; si no, iniciarlo en segundo plano
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4100/api/health' -TimeoutSec 2; exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
  echo Iniciando servidor SIGA-UEFP...
  start /min "SIGA-UEFP Servidor" cmd /c "node server\index.js"
  timeout /t 2 /nobreak >nul
)

:: Abrir en modo App Pantalla Completa Real (Edge o Chrome)
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:4100 --start-fullscreen
  exit
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:4100 --start-fullscreen
  exit
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:4100 --start-fullscreen
  exit
)
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
  start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:4100 --start-fullscreen
  exit
)

:: Respaldo: navegador predeterminado
start "" "http://127.0.0.1:4100"
