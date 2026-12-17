@echo off
rem Stops the process listening on the CareConnect port (default 8085). Only that PID is ended.
set PORT=%1
if "%PORT%"=="" set PORT=8085
for /f "tokens=5" %%p in ('netstat -ano ^| findstr "127.0.0.1:%PORT% " ^| findstr LISTENING') do (
  echo Stopping PID %%p listening on %PORT%
  taskkill /PID %%p
)
