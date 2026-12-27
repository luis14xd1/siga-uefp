@echo off
title Tunel HTTPS Seguro para Instalar SIGA-UEFP como App en Celular y Tablet
cd /d "%~dp0"

echo ============================================================================
echo   SIGA-UEFP · ENLACE HTTPS SEGURO PARA INSTALAR COMO APP EN ANDROID/TABLET
echo ============================================================================
echo.
echo Chrome en Android y Tablets EXIGE un enlace HTTPS con certificado valido
echo para mostrar "Instalar aplicacion" (WebAPK) en lugar de "Acceso directo".
echo.
echo 1) Verificando servidor SIGA-UEFP en puerto 4100...
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:4100/api/health' -TimeoutSec 2; exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
  echo Iniciando servidor SIGA-UEFP...
  start /min "SIGA-UEFP Servidor" cmd /c "node server\index.js"
  timeout /t 2 /nobreak >nul
)

echo.
echo 2) Abriendo tunel HTTPS seguro (copia la URL https://... que aparezca abajo
echo    y abrela en Chrome de tu telefono o tablet para ver "Instalar aplicacion"):
echo.
ssh -o StrictHostKeyChecking=no -R 80:127.0.0.1:4100 nokey@localhost.run
pause
