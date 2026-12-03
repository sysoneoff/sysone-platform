@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 goto missing
node.exe -e "require('node:sqlite')" >nul 2>nul
if errorlevel 1 goto missing
node.exe "tools\project-one\local.mjs" --desktop
if errorlevel 1 pause
exit /b
:missing
echo Owner Studio uchun Node.js 22.13 yoki yangiroq versiya kerak.
echo SysOne.exe orqali tayyor nashrni ochishingiz mumkin.
pause
