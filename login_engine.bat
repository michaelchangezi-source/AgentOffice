@echo off
rem ASCII-only launcher: real logic lives in login_engine.ps1 (UTF-8 safe)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0login_engine.ps1"
pause
