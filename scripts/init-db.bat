@echo off
rem Creates the demo database (refuses if one already holds data) and writes data\demo-accounts.txt
cd /d "%~dp0.."
node server\db\seed.js
