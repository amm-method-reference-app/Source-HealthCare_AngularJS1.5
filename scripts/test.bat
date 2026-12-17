@echo off
cd /d "%~dp0.."
call npm run test:server && call npm run test:client
