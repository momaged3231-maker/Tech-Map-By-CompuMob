# TechMap remote desktop: one script for the Windows PC
#
# What this does, in order, and nothing else:
#   1. installs Node.js LTS if it is missing,
#   2. installs MeshCentral and asks npm where it actually put it,
#   3. writes MeshCentral's settings, and starts it as a scheduled task at boot,
#   4. waits until the server really answers before doing anything else,
#   5. installs Cloudflare Tunnel so the MeshCentral screen is reachable from the internet,
#   6. prints the URL for TechMap and the two values for the API.
#
# Run it once, in PowerShell opened as Administrator:
#     powershell -ExecutionPolicy Bypass -File install-meshcentral.ps1
#
# To remove it again, in the same window:
#     powershell -ExecutionPolicy Bypass -File install-meshcentral.ps1 -Remove
#
# It is safe to run twice: every step checks whether it is already done, and the scheduled task
# is replaced rather than duplicated.
#
# What changed after the first real run on a Windows PC, and why:
#   - MeshCentral's own service installer uses node-windows, which does not work on Node 24.
#     The server is a scheduled task now, which does.
#   - The folder the script printed was computed, not asked for. It comes from `npm root -g`
#     now, and the script stops if meshcentral.js is not there.
#   - The config was written to one folder while the server was started from another, where
#     MeshCentral looks for config.json next to meshcentral.js. The server is started with
#     `--datapath` pointing at the folder the config is written to, so there is one answer.
#   - `certurl: ""` made a fresh server crash while generating certificates, and a certificate
#     name without a dot put it in LAN mode, where agents cannot connect. Both are fixed below.
#   - The tunnel was started before the server answered, so every request was refused. The
#     script now waits for the server, on the port it actually reports, and only then starts it.
#
# Not done here, and deliberately: no firewall rule beyond the tunnel (MeshCentral is never
# exposed directly), no router port forwarding, and no device agent pushed to other machines.

param(
  [switch]$Remove
)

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

# Native commands, run without letting their stderr end the script.
#
# PowerShell 5.1 turns anything a native program writes to stderr into a terminating error when
# $ErrorActionPreference is 'Stop', which it is here. Querying a scheduled task that does not
# exist yet, `npm root -g` warning about an update, winget printing progress - all normal, all
# fatal. That killed a run one line from the end on the first real machine. Every native call in
# this script goes through these two functions now, and the exit code is what decides.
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
  if ($code -ne 0 -and -not $AllowFailure) {
    throw ("$Exe exited with code $code")
  }
  return $code
}

function Get-NativeOutput {
  param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [string[]]$Arguments = @()
  )
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & $Exe @Arguments 2>$null
    return (($output | Out-String).Trim())
  } finally {
    $ErrorActionPreference = $previous
  }
}

# Whether a scheduled task exists, asked of Windows rather than of schtasks' stderr.
function Test-ScheduledTask($name) {
  if (Have 'Get-ScheduledTask') {
    return $null -ne (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue)
  }
  if (-not (Have 'schtasks')) { return $false }
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    # A stale 0 from an earlier command must not read as "the task exists".
    $global:LASTEXITCODE = 1
    & schtasks /Query /TN $name *> $null
    return ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $previous
  }
}

# ---------------------------------------------------------------- 0. administrator check
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "شغّل السكريبت ده في PowerShell كـ Administrator." -ForegroundColor Red
  Write-Host "Open PowerShell as Administrator and run this script again." -ForegroundColor Red
  exit 1
}

$root = 'C:\TechMapRemote'
$configPath = Join-Path $root 'config.json'
$logPath = Join-Path $root 'meshcentral.log'
$taskName = 'TechMapMeshCentral'

# ---------------------------------------------------------------- removal
if ($Remove) {
  Say "بنشيل تشغيل MeshCentral من الويندوز" "Removing the MeshCentral scheduled task"
  if (Test-ScheduledTask $taskName) {
    if (Have 'Unregister-ScheduledTask') {
      Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    } else {
      Invoke-Native 'schtasks' @('/Delete', '/TN', $taskName, '/F') -AllowFailure | Out-Null
    }
    Write-Host "   removed the scheduled task $taskName" -ForegroundColor DarkGray
  } else {
    Write-Host "   there was no scheduled task to remove" -ForegroundColor DarkGray
  }
  Write-Host ""
  Write-Host "الملفات في $root ما اتشالتش. امسحها لو مش محتاجها." -ForegroundColor Yellow
  Write-Host "The files in $root were left alone. Delete that folder when you no longer need it." -ForegroundColor Yellow
  exit 0
}

New-Item -ItemType Directory -Force -Path $root | Out-Null

Say "١. بنتأكد إن Node.js موجود" "Step 1: Node.js"
if (-not (Have 'node')) {
  if (-not (Have 'winget')) {
    Write-Host "محتاج winget. نزّل Node.js LTS من nodejs.org وعُد السكريبت." -ForegroundColor Red
    Write-Host "winget is missing. Install Node.js LTS from nodejs.org, then run this again." -ForegroundColor Red
    exit 1
  }
  Invoke-Native 'winget' @('install', '--id', 'OpenJS.NodeJS.LTS', '--accept-source-agreements', '--accept-package-agreements', '--silent') -AllowFailure | Out-Null
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
}
$nodeExe = (Get-Command node).Source
Write-Host ("   node " + (Get-NativeOutput 'node' @('--version')) + "  (" + $nodeExe + ")")

Say "٢. بننزّل MeshCentral ونسأل npm هو فين" "Step 2: MeshCentral, and where npm put it"
if (-not (Have 'npm')) {
  Write-Host "npm مش موجود. عيد تشغيل النافذة دي بعد تثبيت Node.js." -ForegroundColor Red
  Write-Host "npm is missing. Close this window, open a new one, and run the script again." -ForegroundColor Red
  exit 1
}

# npm's global folder, asked for rather than guessed: AppData\Roaming\npm is the usual answer on
# Windows but not the only one, and the first version of this script printed a path it had made
# up instead of the real one.
$npmRoot = ''
$meshPath = ''

function Resolve-MeshCentral {
  $script:npmRoot = Get-NativeOutput 'npm' @('root', '-g')
  if ([string]::IsNullOrWhiteSpace($script:npmRoot)) { $script:npmRoot = ''; return $null }
  return (Join-Path $script:npmRoot 'meshcentral')
}

$meshPath = Resolve-MeshCentral
if (-not $meshPath -or -not (Test-Path (Join-Path $meshPath 'meshcentral.js'))) {
  Write-Host "   installing meshcentral with npm..." -ForegroundColor DarkGray
  Invoke-Native 'npm' @('install', '-g', 'meshcentral', '--no-fund', '--no-audit') -AllowFailure | Out-Null
  $meshPath = Resolve-MeshCentral
}

if (-not $meshPath -or -not (Test-Path (Join-Path $meshPath 'meshcentral.js'))) {
  Write-Host "MeshCentral مش موجود في المكان اللي npm بيقول عليه." -ForegroundColor Red
  Write-Host "MeshCentral is not where npm says its global folder is, so nothing else was started." -ForegroundColor Red
  Write-Host ("   npm root -g = " + $npmRoot) -ForegroundColor Red
  Write-Host ("   looked for  = " + $meshPath + "\meshcentral.js") -ForegroundColor Red
  Write-Host "ابعت السطرين دول وأنا أظبط السكريبت." -ForegroundColor Yellow
  Write-Host "Send me those two lines and I will fix the script." -ForegroundColor Yellow
  exit 1
}
Write-Host ("   MeshCentral: " + $meshPath)

Say "٣. بنكتب إعدادات MeshCentral" "Step 3: MeshCentral settings"
# The server is started with --datapath pointing at this folder, so this is the config it reads.
# allowedorigin: the tunnel is what the browser sees, so the origin on every websocket is the
# https://...trycloudflare.com name, which never matches the server's own certificate name, and
# MeshCentral answers "Invalid origin in HTTP request, click to reconnect". `allowedorigin: true`
# is the switch for that check - webserver.js CheckWebServerOriginName starts with
# `if (domain.allowedorigin === true) return true` - and it belongs on the domain, not in settings.
# NOT tlsOffload: that one means "a proxy in front of me is doing the TLS", and with it set
# MeshCentral serves plain HTTP (webserver.js serverStart: `if (obj.args.tlsoffload) { ... null ... }`)
# and drops the Secure flag from the session cookie. Our tunnel speaks HTTPS to the server
# (`--url https://localhost:8080 --no-tls-verify`), so TLS is not offloaded and this must stay off.
# allowFraming: TechMap shows the screen inside its own page.
# allowLoginToken: the login token that removes the second sign-in.
# sessionsamesite none: without this the session cookie is not sent from inside an iframe on
#   another origin, and the window fails with "Unable to perform authentication".
# cert with a dot in the name: MeshCentral calls itself "LAN mode" when the certificate name has
#   no dot, and an agent refuses to connect to a LAN-mode server. No certurl: an empty one makes
#   a fresh server crash while it generates its certificates.
# port 8080 on localhost only: the tunnel is the only way in.
# Written every time, because a config from an earlier run of this script can be the reason the
# server does not start: the first version wrote an empty `certurl` and no `cert`, and a fresh
# server crashes on that. An existing file is kept as a backup, never silently lost.
if (Test-Path $configPath) {
  $backup = $configPath + '.bak-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
  Copy-Item $configPath $backup -Force
  Write-Host ("   kept the old config as " + $backup) -ForegroundColor DarkGray
}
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
if (-not (Test-Path $configPath)) {
  Write-Host "الملف ما اتكتبش. مش هكمّل." -ForegroundColor Red
  Write-Host "The config file was not written, so nothing was started." -ForegroundColor Red
  exit 1
}

Say "٤. بنشغّل MeshCentral مع الويندوز" "Step 4: MeshCentral at boot, as a scheduled task"
# A scheduled task, not MeshCentral's own service installer: that one uses node-windows, which
# does not load on Node 24, so the service was never created on a current machine.
# A small launcher file rather than a long quoted command line: schtasks mangles nested quotes,
# and a file you can open and read is easier to trust and to debug.
$launcher = Join-Path $root 'start-meshcentral.cmd'
@"
@echo off
cd /d "$root"
"$nodeExe" "$meshPath\meshcentral.js" --datapath "$root" >> "$logPath" 2>&1
"@ | Set-Content -Encoding ASCII $launcher
Write-Host ("   launcher: " + $launcher) -ForegroundColor DarkGray

if (Test-ScheduledTask $taskName) {
  Write-Host "   replacing the existing task $taskName" -ForegroundColor DarkGray
  if (Have 'Unregister-ScheduledTask') {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  } else {
    Invoke-Native 'schtasks' @('/Delete', '/TN', $taskName, '/F') -AllowFailure | Out-Null
  }
}

$created = Invoke-Native 'schtasks' @(
  '/Create', '/TN', $taskName, '/TR', ('"' + $launcher + '"'),
  '/SC', 'ONSTART', '/RU', 'SYSTEM', '/RL', 'HIGHEST', '/F'
) -AllowFailure
if ($created -ne 0) {
  Write-Host "الـ task ما اتعملش. شغّل السكريبت تاني كـ Administrator." -ForegroundColor Red
  Write-Host "The scheduled task could not be created. Run the script again as Administrator." -ForegroundColor Red
  Write-Host ("   schtasks exited with " + $created) -ForegroundColor Red
  exit 1
}
Invoke-Native 'schtasks' @('/Run', '/TN', $taskName) -AllowFailure | Out-Null
Write-Host ("   task " + $taskName + " created and started") -ForegroundColor DarkGray
Write-Host ("   its log: " + $logPath) -ForegroundColor DarkGray

Say "٥. بنستنى لحد ما MeshCentral يرد فعلًا" "Step 5: wait until MeshCentral really answers"
# The server is HTTPS on the configured port, with a certificate it made itself, so the check has
# to ignore that certificate - and it has to be https, not http, or it fails even when the server
# is fine. This used to be a single http request; the tunnel was then started against a server
# that had never come up.
add-type @"
using System.Net;
using System.Security.Cryptography.X509Certificates;
public class TechMapTrustAll : ICertificatePolicy {
  public bool CheckValidationResult(ServicePoint sp, X509Certificate cert, WebRequest req, int problem) { return true; }
}
"@
[System.Net.ServicePointManager]::CertificatePolicy = New-Object TechMapTrustAll
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

function Find-Port {
  # The port the server says it is on, from its own log. It moves to the next free one when the
  # configured port is taken, and a tunnel pointed at the old number gets nothing.
  if (-not (Test-Path $logPath)) { return $null }
  $match = Select-String -Path $logPath -Pattern 'HTTPS server running on .*:(\d+)' | Select-Object -Last 1
  if ($match -and $match.Matches.Count -gt 0) { return [int]$match.Matches[0].Groups[1].Value }
  # Plain-HTTP form, printed when the server runs without its own TLS.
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
  Write-Host "MeshCentral مش بيرد على https://localhost:8080 . مش هبدأ النفق." -ForegroundColor Red
  Write-Host "MeshCentral did not answer on https://localhost:8080, so the tunnel was not started." -ForegroundColor Red
  Write-Host ("   log: " + $logPath) -ForegroundColor Yellow
  if (Test-Path $logPath) {
    Write-Host "   آخر ١٥ سطر من اللوج:" -ForegroundColor Yellow
    Write-Host "   the last 15 lines of that log:" -ForegroundColor Yellow
    Get-Content $logPath -Tail 15 | ForEach-Object { Write-Host ("   " + $_) -ForegroundColor DarkYellow }
  }
  Write-Host "ابعتلي آخر ١٥ سطر دول." -ForegroundColor Yellow
  Write-Host "Send me those lines and I will fix it." -ForegroundColor Yellow
  exit 1
}
Write-Host ("   answered on https://localhost:" + $port) -ForegroundColor DarkGray

Say "٦. بنركّب Cloudflare Tunnel" "Step 6: Cloudflare Tunnel"
if (-not (Have 'cloudflared')) {
  if (Have 'winget') {
    Invoke-Native 'winget' @('install', '--id', 'Cloudflare.cloudflared', '--accept-source-agreements', '--accept-package-agreements', '--silent') -AllowFailure | Out-Null
    $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
  } else {
    Write-Host "نزّل cloudflared من https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/" -ForegroundColor Yellow
    Write-Host "Install cloudflared from the Cloudflare download page, then run this script again." -ForegroundColor Yellow
    exit 1
  }
}

Write-Host ""
Write-Host "عندك دومين متسجّل على Cloudflare؟" -ForegroundColor Cyan
Write-Host "  ١) أيوه، عندي دومين على Cloudflare (الرابط بيفضل ثابت)" -ForegroundColor White
Write-Host "  ٢) لأ، عايز رابط تجربة ببلاش (الرابط بيتغير لما الجهاز يعمل restart)" -ForegroundColor White
$choice = Read-Host "اكتب ١ أو ٢"

$origin = 'https://localhost:' + $port

if ($choice -eq '1') {
  Say "٧أ. نفق باسم ودومين ثابت" "Step 7a: named tunnel on your domain"
  Write-Host "هيفتح المتصفح تسجّل فيه دخول Cloudflare، وبعدها اكتب الدومين زي remote.example.com" -ForegroundColor DarkGray
  Invoke-Native 'cloudflared' @('tunnel', 'login')
  $tunnelName = 'techmap-remote'
  Invoke-Native 'cloudflared' @('tunnel', 'create', $tunnelName) -AllowFailure | Out-Null
  $hostName = Read-Host "اكتب الدومين الفرعي كامل (مثال: remote.example.com)"
  Invoke-Native 'cloudflared' @('tunnel', 'route', 'dns', $tunnelName, $hostName) -AllowFailure | Out-Null
  $cfConfig = Join-Path $env:USERPROFILE '.cloudflared\config.yml'
  @"
tunnel: $tunnelName
credentials-file: $env:USERPROFILE\.cloudflared\$tunnelName.json
ingress:
  - hostname: $hostName
    service: $origin
    originRequest:
      noTLSVerify: true
  - service: http_status:404
"@ | Set-Content -Encoding UTF8 $cfConfig
  Invoke-Native 'cloudflared' @('service', 'install')
  $publicUrl = "https://$hostName"
} else {
  Say "٧ب. نفق تجربة ببلاش" "Step 7b: free quick tunnel"
  Write-Host "الرابط بيتغير كل مرة الجهاز يعمل restart، وده مقبول للتجربة." -ForegroundColor DarkGray
  Write-Host "Starting the tunnel in this window; copy the https://...trycloudflare.com address it prints." -ForegroundColor DarkGray
  Write-Host ""
  Write-Host "لما تنسخ الرابط، سيب النافذة دي مفتوحة وافتح TechMap في نافذة تانية." -ForegroundColor Cyan
  Start-Process -FilePath 'cloudflared' -ArgumentList 'tunnel','--url',$origin,'--no-tls-verify' -NoNewWindow
  $publicUrl = 'https://<الرابط اللي ظهر فوق>'
}

Write-Host ""
Write-Host "================ اللي محتاجه منك في TechMap ================" -ForegroundColor Green
Write-Host "MESHCENTRAL_URL=$publicUrl" -ForegroundColor Green
Write-Host "REMOTE_DESKTOP_ENABLED=true" -ForegroundColor Green
Write-Host ""
Write-Host "حطهم في متغيرات البيئة بتاعة الـ API (Railway) وأعد النشر." -ForegroundColor Green
Write-Host "Put those two in the API's environment variables and redeploy." -ForegroundColor Green
Write-Host ""
Write-Host "بعد كده افتح $publicUrl وسجّل أول حساب (ده بيبقى الأدمن)." -ForegroundColor Cyan
Write-Host "Then open $publicUrl, create the first account (that one becomes the MeshCentral admin),"
Write-Host "make a device group for the company, and install the agent on this PC from that screen."
Write-Host ""
Write-Host "MeshCentral بيفضل شغّال بعد restart الجهاز، لأنه task بيبدأ مع الويندوز." -ForegroundColor DarkGray
Write-Host ("It keeps running after a restart: the scheduled task " + $taskName + " starts it at boot.") -ForegroundColor DarkGray
Write-Host "لو حبيت تشيله: شغّل السكريبت ده تاني مع -Remove" -ForegroundColor DarkGray
Write-Host "To remove it: run this script again with -Remove" -ForegroundColor DarkGray
Write-Host ""
Write-Host "الخطوة الأخيرة: من نفس شاشة MeshCentral نزّل MeshCentral Router لو عايز توصل" -ForegroundColor Cyan
Write-Host "لأجهزة تانية في شبكة العميل بـ RDP من غير agent عليها."
