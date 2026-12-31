# TechMap remote desktop: the proxy fix, on its own
#
# One job: make the MeshCentral already running on this PC accept requests that arrive through
# the Cloudflare tunnel. It rewrites C:\TechMapRemote\config.json with the setting that does
# that, restarts the scheduled task, and waits until the server answers again. It does not
# install anything, does not touch the tunnel, and does not ask a single question.
#
# The setting is `allowedorigin: true` on the default domain. Behind the tunnel the browser's
# origin is the https://...trycloudflare.com name, which never matches the server's own
# certificate name, so MeshCentral closes every websocket with "Invalid origin in HTTP request,
# click to reconnect". webserver.js CheckWebServerOriginName starts with
# `if (domain.allowedorigin === true) return true`.
#
# tlsOffload is deliberately NOT written: it means "a proxy in front of me does the TLS", and
# with it set MeshCentral serves plain HTTP and drops the Secure flag from its session cookie.
# The tunnel speaks HTTPS to the server (cloudflared --url https://localhost:8080 --no-tls-verify).
#
# Run it in PowerShell opened as Administrator:
#     powershell -ExecutionPolicy Bypass -File apply-proxy-fix.ps1
#
# The old config is kept as config.json.bak-<date> every time, so running it twice is harmless.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Say($arabic, $english) {
  Write-Host ""
  Write-Host "== $arabic" -ForegroundColor Cyan
  Write-Host "   $english" -ForegroundColor DarkGray
}

function Have($command) {
  return $null -ne (Get-Command $command -ErrorAction SilentlyContinue)
}

# Native commands, run without letting their stderr end the script: PowerShell 5.1 turns
# anything a native program writes to stderr into a terminating error while
# $ErrorActionPreference is 'Stop', and schtasks writes to stderr whenever a task is not there.
function Invoke-Native {
  param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [string[]]$Arguments = @(),
    [switch]$AllowFailure
  )
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Exe @Arguments 2>&1 | ForEach-Object { Write-Host ("   " + $_) -ForegroundColor DarkGray }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
  if (-not $code) { $code = 0 }
  if ($code -ne 0 -and -not $AllowFailure) { throw ("$Exe exited with code $code") }
  return $code
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "شغّل السكريبت ده في PowerShell كـ Administrator." -ForegroundColor Red
  Write-Host "Open PowerShell as Administrator and run this script again." -ForegroundColor Red
  exit 1
}

$root = 'C:\TechMapRemote'
$configPath = Join-Path $root 'config.json'
$taskName = 'TechMapMeshCentral'

Say "١. بنتأكد إن الإعدادات والملف موجودين" "Step 1: the config and the task are there"
if (-not (Test-Path $configPath)) {
  Write-Host "مش لاقي $configPath — شغّل سكريبت التثبيت الأول." -ForegroundColor Red
  Write-Host "There is no $configPath, so the installer has not run on this PC yet." -ForegroundColor Red
  exit 1
}
$hasTask = $false
if (Have 'Get-ScheduledTask') {
  $hasTask = $null -ne (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue)
}
if (-not $hasTask) {
  Write-Host "مش لاقي المهمة $taskName — شغّل سكريبت التثبيت الأول." -ForegroundColor Red
  Write-Host "The scheduled task $taskName is not there, so the installer has not run on this PC yet." -ForegroundColor Red
  exit 1
}

Say "٢. بنكتب الإعدادات الجديدة" "Step 2: writing the settings that accept a proxy in front"
$backup = $configPath + '.bak-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
Copy-Item $configPath $backup -Force
Write-Host ("   kept the old config as " + $backup) -ForegroundColor DarkGray

# Written whole rather than patched field by field: PowerShell cannot parse MeshCentral's config
# (its default domain is the empty-string key, which ConvertFrom-Json refuses), and a half-parsed
# rewrite is how a config gets quietly broken.
@'
{
  "settings": {
    "port": 8080,
    "aliasPort": 443,
    "cert": "techmap-remote.local",
    "allowFraming": true,
    "allowLoginToken": true,
    "sessionsamesite": "none",
    "selfUpdate": false,
    "minify": true
  },
  "domains": {
    "": {
      "title": "TechMap Remote",
      "title2": "CompuMob",
      "allowedorigin": true
    }
  }
}
'@ | Set-Content -Encoding UTF8 $configPath
Write-Host ("   wrote " + $configPath) -ForegroundColor DarkGray

Say "٣. بنعيد تشغيل MeshCentral" "Step 3: restarting the server"
Invoke-Native 'schtasks' @('/End', '/TN', $taskName) -AllowFailure | Out-Null
Start-Sleep -Seconds 3
Invoke-Native 'schtasks' @('/Run', '/TN', $taskName) | Out-Null

Say "٤. بنستنى لحد ما يرد تاني" "Step 4: waiting for it to answer again"
add-type @"
using System.Net;
using System.Security.Cryptography.X509Certificates;
public class TechMapTrustAll2 : ICertificatePolicy {
  public bool CheckValidationResult(ServicePoint sp, X509Certificate cert, WebRequest req, int problem) { return true; }
}
"@
[System.Net.ServicePointManager]::CertificatePolicy = New-Object TechMapTrustAll2
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$logPath = Join-Path $root 'meshcentral.log'
function Find-Port {
  if (-not (Test-Path $logPath)) { return $null }
  $match = Select-String -Path $logPath -Pattern 'HTTPS server running on .*:(\d+)' | Select-Object -Last 1
  if ($match -and $match.Matches.Count -gt 0) { return [int]$match.Matches[0].Groups[1].Value }
  $match = Select-String -Path $logPath -Pattern 'HTTP server running on port (\d+)' | Select-Object -Last 1
  if ($match -and $match.Matches.Count -gt 0) { return [int]$match.Matches[0].Groups[1].Value }
  return $null
}

$port = 8080
$answered = $false
$deadline = (Get-Date).AddSeconds(120)
while ((Get-Date) -lt $deadline) {
  foreach ($candidate in @($port, (Find-Port)) | Where-Object { $_ }) {
    try {
      $probe = Invoke-WebRequest -Uri ("https://localhost:" + $candidate + "/") -UseBasicParsing -TimeoutSec 5
      if ($probe.StatusCode -eq 200) { $port = $candidate; $answered = $true; break }
    } catch { }
  }
  if ($answered) { break }
  Start-Sleep -Seconds 3
}

if (-not $answered) {
  Write-Host "MeshCentral ما ردّش بعد التعديل." -ForegroundColor Red
  Write-Host "MeshCentral did not answer after the change." -ForegroundColor Red
  Write-Host ("   log: " + $logPath) -ForegroundColor Yellow
  if (Test-Path $logPath) { Get-Content $logPath -Tail 15 | ForEach-Object { Write-Host ("   " + $_) -ForegroundColor DarkYellow } }
  Write-Host "ابعتلي آخر ١٥ سطر دول." -ForegroundColor Yellow
  Write-Host "Send me those lines." -ForegroundColor Yellow
  exit 1
}

Write-Host ""
Write-Host ("خلص: السيرفر شغال على https://localhost:" + $port + " ومستقبل الطلبات من النفق.") -ForegroundColor Green
Write-Host ("Done: the server answers on https://localhost:" + $port + " and now accepts requests from the tunnel.") -ForegroundColor Green
Write-Host ""
Write-Host "افتح رابط trycloudflare اللي في نافذة النفق، ولو ظهرت شاشة TechMap Remote يبقى تمام." -ForegroundColor Cyan
Write-Host "Open the trycloudflare address from the tunnel window; if the TechMap Remote screen appears, it works."
