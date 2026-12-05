@echo off
rem ASCII-only: one-time setup so AgentOffice server auto-starts hidden at login.
rem After this, bookmark http://127.0.0.1:8642/ in your browser.
powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $lnk = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\AgentOffice.lnk'; $s = $ws.CreateShortcut($lnk); $s.TargetPath = '%~dp0start_hidden.vbs'; $s.WorkingDirectory = '%~dp0'; $s.Description = 'AI Agent Office server'; $s.Save(); Write-Host ('Startup shortcut installed: ' + $lnk)"
echo.
echo Starting the server now (no need to reboot)...
wscript "%~dp0start_hidden.vbs"
echo Done. Open http://127.0.0.1:8642/ in your browser.
pause
