@echo off
rem ASCII-only launcher (Chinese comments in .bat break cmd.exe codepage parsing)
cd /d %~dp0
where python >nul 2>nul
if %errorlevel%==0 (
  python server.py --open
  goto :end
)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py --open
  goto :end
)
if exist "C:\Users\staff\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe" (
  "C:\Users\staff\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe" server.py --open
  goto :end
)
echo Python not found. Please install Python 3 from python.org and tick "Add to PATH".
:end
pause
