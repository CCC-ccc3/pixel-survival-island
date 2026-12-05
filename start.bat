@echo off
rem ASCII-only wrapper: keep this file plain ASCII so cmd never mis-parses it.
rem Real logic lives in start.ps1 (UTF-8 with BOM), so Chinese text renders correctly.
rem Usage: start.bat              -> web version, MySQL (default)
rem        start.bat h2           -> web version, embedded H2 file database
setlocal
set "PS1=%~dp0start.ps1"
if not exist "%PS1%" (
  echo start.ps1 not found next to this file.
  pause
  exit /b 1
)
set "FLAG="
if /i "%~1"=="h2"           set "FLAG=-H2"
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" %FLAG%
exit /b %errorlevel%
