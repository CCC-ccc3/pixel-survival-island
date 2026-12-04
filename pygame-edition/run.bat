@echo off
rem ASCII-only wrapper so cmd never mis-parses it (Chinese text lives in run.ps1).
setlocal
set "PS1=%~dp0run.ps1"
if not exist "%PS1%" (
  echo run.ps1 not found next to this file.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" %*
exit /b %errorlevel%
