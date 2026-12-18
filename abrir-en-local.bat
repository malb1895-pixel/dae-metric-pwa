@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Compilando DAE Metric Viewer por primera vez...
  call npm.cmd run build
  if errorlevel 1 (
    echo Error al compilar la aplicacion.
    pause
    exit /b 1
  )
)
echo Iniciando DAE Metric Viewer en servidor local offline...
node scripts\serve-local.mjs
pause
