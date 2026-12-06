@echo off
setlocal
cd /d "%~dp0..\.."
where py.exe >nul 2>nul
if not errorlevel 1 (
  py -3 tools\platform\publisher-desktop.py
) else (
  python tools\platform\publisher-desktop.py
)
if errorlevel 1 pause
