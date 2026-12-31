@echo off
cd /d "%~dp0"
echo Starting Physics II Simulator at http://127.0.0.1:3457 ...
start "" "http://127.0.0.1:3457"
node server.js
pause
