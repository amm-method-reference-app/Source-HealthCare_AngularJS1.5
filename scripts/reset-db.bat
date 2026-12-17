@echo off
rem Deletes the demo database after checking its marker and asking for a typed phrase.
cd /d "%~dp0.."
node scripts\reset-db.js
