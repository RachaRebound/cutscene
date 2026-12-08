@echo off
rem Starts CUTSCENE on this computer and opens it in your browser.
rem Keep this window open while you use the site; close it to stop the server.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo CUTSCENE needs Node.js 20 or newer. Get it from https://nodejs.org and run this again.
  pause
  exit /b 1
)
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 1; Start-Process 'http://localhost:3000'"
node server.js
if errorlevel 1 pause
