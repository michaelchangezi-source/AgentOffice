param([switch]$CheckOnly)
# 引擎登入（一次過）。自動搵最新 claude.exe，兩部機通用。
$found = @()
$p1 = Join-Path $env:LOCALAPPDATA 'Packages'
$found += Get-ChildItem "$p1\Claude_*\LocalCache\Roaming\Claude\claude-code" -Recurse -Filter claude.exe -ErrorAction SilentlyContinue
$p2 = Join-Path $env:APPDATA 'Claude\claude-code'
$found += Get-ChildItem $p2 -Recurse -Filter claude.exe -ErrorAction SilentlyContinue
$cmd = Get-Command claude -ErrorAction SilentlyContinue
if ($cmd) { $claude = $cmd.Source }
elseif ($found) { $claude = ($found | Sort-Object FullName | Select-Object -Last 1).FullName }
else { $claude = $null }

if (-not $claude) {
    Write-Host "搵唔到 claude.exe：請確認呢部機已裝 Claude desktop app 或者 Claude Code CLI。" -ForegroundColor Red
    exit 1
}
if ($CheckOnly) {
    Write-Host "FOUND: $claude"
    exit 0
}
Write-Host "=============================================="
Write-Host " 引擎登入（一次過，之後唔使再做）" -ForegroundColor Yellow
Write-Host ""
Write-Host " 一陣會開 Claude Code，跟住做三步："
Write-Host "   1. 打  /login  然後 Enter"
Write-Host "   2. 揀 Claude account 方式，去瀏覽器撳批准"
Write-Host "   3. 見到登入成功，打  /exit  然後 Enter"
Write-Host "=============================================="
Write-Host ""
& $claude
Write-Host ""
if (Test-Path (Join-Path $env:USERPROFILE '.claude\.credentials.json')) {
    Write-Host "登入成功！返去辦公室，喺失敗任務卡撳「重試」。" -ForegroundColor Green
} else {
    Write-Host "似乎未完成登入（搵唔到憑證檔）。可以再 double-click 呢個檔試多次。" -ForegroundColor Red
}
