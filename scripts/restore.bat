@echo off
rem Usage: scripts\restore.bat backups\careconnect-<timestamp>.sqlite   (stop the server first)
cd /d "%~dp0.."
node scripts\restore.js %1
