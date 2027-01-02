# TechMap remote desktop: a tunnel address that survives a restart
#
# The quick tunnel (cloudflared --url ...) gets a new random name every time it starts, so the
# address TechMap points at dies whenever this PC restarts. ngrok's free plan gives the account
# one permanent dev domain (<name>.ngrok-free.app) that does not change, and `ngrok http` uses it
# automatically.
#
# What this script does, once:
#   1. installs ngrok if it is not there (winget),
#   2. stores the account's authtoken on this PC (you paste it once; it is not printed back),
#   3. starts ngrok against the MeshCentral already running on https://localhost:8080,
#   4. registers a scheduled task so the tunnel comes back by itself after a restart,
#   5. prints the permanent address to put into TechMap.
#
# Before it runs, you need one thing: an ngrok account (free, no card) at
# https://dashboard.ngrok.com/signup - sign in with Google or GitHub - and the authtoken from
# https://dashboard.ngrok.com/get-started/your-authtoken
#
# Run it in a normal PowerShell window (no Administrator needed):
#     powershell -ExecutionPolicy Bypass -File set-up-stable-tunnel.ps1
#
# The authtoken is a secret. Copy it from the vault or the ngrok dashboard and just run the
# command: if the clipboard holds a token, the script offers it and you press Enter. Typing it at
# the hidden prompt works too, and so does -Authtoken, but a token typed on a command line stays
# in PowerShell's history, so the clipboard is the better route.

param(
  [string]$Authtoken,
  [string]$AuthtokenFile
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

# PowerShell 5.1 turns anything a native program writes to stderr into a terminating error while
# $ErrorActionPreference is 'Stop', so every native call goes through this.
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

$taskName = 'TechMapTunnel'

Say "١. بنتأكد إن MeshCentral شغال" "Step 1: MeshCentral is running"
add-type @"
using System.Net;
using System.Security.Cryptography.X509Certificates;
public class TechMapTrustAll3 : ICertificatePolicy {
  public bool CheckValidationResult(ServicePoint sp, X509Certificate cert, WebRequest req, int problem) { return true; }
}
"@
[System.Net.ServicePointManager]::CertificatePolicy = New-Object TechMapTrustAll3
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
try {
  $probe = Invoke-WebRequest -Uri 'https://localhost:8080/' -UseBasicParsing -TimeoutSec 8
} catch {
  Write-Host "MeshCentral مش شغال على https://localhost:8080." -ForegroundColor Red
  Write-Host "MeshCentral is not answering on https://localhost:8080, so there is nothing to publish yet." -ForegroundColor Red
  Write-Host "شغّل سكريبت التثبيت الأول، وبعدها شغّل ده تاني." -ForegroundColor Yellow
  exit 1
}
if ($probe.StatusCode -ne 200) {
  Write-Host ("MeshCentral answered " + $probe.StatusCode + " instead of 200.") -ForegroundColor Red
  exit 1
}
Write-Host "   MeshCentral answers on https://localhost:8080" -ForegroundColor DarkGray

Say "٢. بننزّل ngrok لو مش موجود" "Step 2: installing ngrok if it is missing"
if (-not (Have 'ngrok')) {
  if (Have 'winget') {
    # ngrok's own install page names the Microsoft Store package, not a community one.
    Invoke-Native 'winget' @('install', 'ngrok', '-s', 'msstore', '--accept-source-agreements', '--accept-package-agreements') -AllowFailure | Out-Null
  } else {
    Write-Host "مفيش winget على الجهاز. نزّل ngrok من https://ngrok.com/download/windows وبعدها شغّل السكريبت تاني." -ForegroundColor Red
    Write-Host "No winget here. Install ngrok from https://ngrok.com/download/windows and run this script again." -ForegroundColor Red
    exit 1
  }
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not (Have 'ngrok')) {
    Write-Host "ngrok لسه مش موجود بعد التنزيل. اقفل النافذة وافتحها تاني وشغّل السكريبت." -ForegroundColor Red
    Write-Host "ngrok is still not on PATH after installing. Close this window, open a new one, and run the script again." -ForegroundColor Red
    exit 1
  }
}
Write-Host ("   ngrok: " + (Get-Command ngrok).Source) -ForegroundColor DarkGray

Say "٣. بنسجّل مفتاح الحساب" "Step 3: storing the account token"
# The token is read without echoing it, handed to ngrok, and never written to this window or to a
# file of ours. ngrok keeps it in its own config.
$needToken = $true
$previous = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
  $check = (& ngrok config check 2>&1 | Out-String)
} finally {
  $ErrorActionPreference = $previous
}
if ($check -match 'Valid configuration file') { $needToken = $false }
if ($needToken) {
  Write-Host "افتح https://dashboard.ngrok.com/get-started/your-authtoken وانسخ الـ authtoken، والصقه هنا." -ForegroundColor Yellow
  Write-Host "Open https://dashboard.ngrok.com/get-started/your-authtoken, copy the authtoken, and paste it here." -ForegroundColor Yellow
  $plain = $null
  if (-not [string]::IsNullOrWhiteSpace($Authtoken)) {
    $plain = $Authtoken.Trim()
  } elseif (-not [string]::IsNullOrWhiteSpace($AuthtokenFile) -and (Test-Path $AuthtokenFile)) {
    $plain = (Get-Content -Path $AuthtokenFile -Raw).Trim()
  } else {
    # A token copied from the vault or the dashboard is on the clipboard; reading it there means
    # it is never typed and never lands in PowerShell's history.
    $clip = $null
    try { $clip = Get-Clipboard -Raw -ErrorAction Stop } catch { }
    if ($clip -and $clip.Trim() -match '^[A-Za-z0-9_\.\-]{20,}$') {
      Write-Host "في توكن في الـ clipboard. دوس Enter تستخدمه، أو اكتب N وتدخله بإيدك." -ForegroundColor Yellow
      Write-Host "There is a token in the clipboard. Press Enter to use it, or type N to enter it yourself." -ForegroundColor Yellow
      $answer = Read-Host "Enter / N"
      if ([string]::IsNullOrWhiteSpace($answer) -or $answer -match '^(y|yes|enter)$') { $plain = $clip.Trim() }
    }
    if ([string]::IsNullOrWhiteSpace($plain)) {
      $secure = Read-Host "Authtoken" -AsSecureString
      $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
    }
  }
  if ([string]::IsNullOrWhiteSpace($plain)) {
    Write-Host "مفيش توكن، مش هقدر أكمل." -ForegroundColor Red
    Write-Host "No token was entered, so there is nothing to authenticate with." -ForegroundColor Red
    exit 1
  }
  Invoke-Native 'ngrok' @('config', 'add-authtoken', $plain) | Out-Null
  $plain = $null
  [System.GC]::Collect()
} else {
  Write-Host "   the account token is already stored on this PC" -ForegroundColor DarkGray
}

Say "٤. بنقفل النفق القديم" "Step 4: stopping the old quick tunnel"
# The old quick tunnel's address is dead the moment this PC restarts, and two tunnels answering for
# the same server only makes it unclear which address TechMap should point at.
$old = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue
if ($old) {
  $old | Stop-Process -Force -ErrorAction SilentlyContinue
  Write-Host "   stopped cloudflared" -ForegroundColor DarkGray
} else {
  Write-Host "   no cloudflared running" -ForegroundColor DarkGray
}

Say "٥. بنشغّل النفق كخدمة بتقوم لوحدها" "Step 5: running the tunnel so it comes back by itself"
# The upstream is https: MeshCentral serves TLS on 8080 itself, and ngrok would otherwise speak
# plain HTTP to it and get nothing.
$ngrokPath = (Get-Command ngrok).Source
$launcher = Join-Path $env:LOCALAPPDATA 'TechMapTunnel.cmd'
$cmd = '@echo off' + "`r`n" + '"' + $ngrokPath + '" http https://localhost:8080 --log=stdout' + "`r`n"
Set-Content -Path $launcher -Value $cmd -Encoding ASCII
Write-Host ("   launcher: " + $launcher) -ForegroundColor DarkGray

$action = New-ScheduledTaskAction -Execute $launcher
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Host ("   task " + $taskName + " registered and started") -ForegroundColor DarkGray

Say "٦. بنقرا العنوان الثابت" "Step 6: reading the permanent address"
# ngrok reports its own tunnels on a local API; the address there is the account's dev domain,
# which is the same after every restart.
$publicUrl = $null
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
  try {
    $tunnels = Invoke-RestMethod -Uri 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 4
    $https = $tunnels.tunnels | Where-Object { $_.public_url -like 'https://*' } | Select-Object -First 1
    if ($https) { $publicUrl = $https.public_url; break }
  } catch { }
  Start-Sleep -Seconds 2
}

if (-not $publicUrl) {
  Write-Host "النفق ماردّش بعنوان خلال دقيقة." -ForegroundColor Red
  Write-Host "The tunnel did not report an address within a minute." -ForegroundColor Red
  Invoke-Native 'ngrok' @('diagnose') -AllowFailure | Out-Null
  exit 1
}

Write-Host ""
Write-Host ("العنوان الثابت بتاعك: " + $publicUrl) -ForegroundColor Green
Write-Host ("Your permanent address: " + $publicUrl) -ForegroundColor Green

# The address existing is not the same as it reaching MeshCentral. The skip header is the one
# ngrok documents for clients you control, so the check sees the server and not the free-plan
# warning page.
$reached = $false
try {
  $check2 = Invoke-WebRequest -Uri $publicUrl -UseBasicParsing -TimeoutSec 20 -Headers @{ 'ngrok-skip-browser-warning' = 'true' }
  if ($check2.StatusCode -eq 200) { $reached = $true }
} catch { }
if ($reached) {
  Write-Host "العنوان بيوصل فعلاً للسيرفر (200)." -ForegroundColor Green
  Write-Host "Checked from this PC: the address reaches MeshCentral (200)." -ForegroundColor Green
} else {
  Write-Host "العنوان اتسجل بس مش بيرد لحد دلوقتي. استنى ١٠ ثواني وجرب تفتحه في المتصفح." -ForegroundColor Yellow
  Write-Host "The address is registered but did not answer yet; give it ten seconds and open it in a browser." -ForegroundColor Yellow
}
Write-Host ""
Write-Host "ابعت العنوان ده وأنا أربطه بزرار الريموت. بعد كده مايتغيرش لو الجهاز عمل restart." -ForegroundColor Cyan
Write-Host "Send that address and it gets wired into the Remote button; it will not change on a restart."
Write-Host ""
Write-Host "ملاحظة: ngrok المجاني بيعرض صفحة تحذير أول مرة كل ٧ أيام في المتصفح؛ دوس Visit وخلاص." -ForegroundColor Yellow
Write-Host "Note: the free ngrok plan shows its warning page once every 7 days per browser; click Visit to continue."
