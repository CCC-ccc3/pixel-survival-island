@echo off
rem ASCII-only wrapper: keep this file plain ASCII so cmd never mis-parses it.
rem Real logic lives in start.ps1 (UTF-8 with BOM), so Chinese text renders correctly.
setlocal
set "PS1=%~dp0start.ps1"
if not exist "%PS1%" (
  echo start.ps1 not found next to this file.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Stop
exit /b %errorlevel%
