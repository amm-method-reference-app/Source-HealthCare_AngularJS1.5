@echo off
rem Starts CareConnect on the configured loopback address (default http://127.0.0.1:8085/)
cd /d "%~dp0.."
node server\index.js
