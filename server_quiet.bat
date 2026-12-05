@echo off
rem ASCII-only: silent version, no browser open, no pause. Used by start_hidden.vbs at boot.
cd /d %~dp0
where python >nul 2>nul
if %errorlevel%==0 (
  python server.py
  goto :eof
)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py
  goto :eof
)
if exist "C:\Users\staff\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe" (
  "C:\Users\staff\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe" server.py
)
