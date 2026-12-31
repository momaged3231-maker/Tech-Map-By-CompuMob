# TechMap remote desktop: one script for the Windows PC
#
# What this does, in order, and nothing else:
#   1. installs Node.js LTS if it is missing,
#   2. installs MeshCentral and runs it as a Windows service on this PC,
#   3. installs Cloudflare Tunnel so the MeshCentral screen is reachable from the internet,
#   4. prints the one URL to put in TechMap, and the two values for the API.
#
# Run it once, in PowerShell opened as Administrator:
#     powershell -ExecutionPolicy Bypass -File install-meshcentral.ps1
#
# It is safe to run twice: every step checks whether it is already done.
#
# Not done here, and deliberately: no firewall rule beyond the tunnel (MeshCentral is never
# exposed directly), no router port forwarding, and no device agent pushed to other machines.
# Other machines on a client's network are reached through the connector machine with
# MeshCentral Router, which is installed by the MeshCentral server itself.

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

# ---------------------------------------------------------------- 0. administrator check
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "شغّل السكريبت ده في PowerShell كـ Administrator." -ForegroundColor Red
  Write-Host "Open PowerShell as Administrator and run this script again." -ForegroundColor Red
  exit 1
}

$root = 'C:\TechMapRemote'
$dataDir = Join-Path $root 'meshcentral-data'
$filesDir = Join-Path $root 'meshcentral-files'
New-Item -ItemType Directory -Force -Path $root, $dataDir, $filesDir | Out-Null

Say "١. بنتأكد إن Node.js موجود" "Step 1: Node.js"
if (-not (Have 'node')) {
  if (-not (Have 'winget')) {
    Write-Host "محتاج winget. نزّل Node.js LTS من nodejs.org وعُد السكريبت." -ForegroundColor Red
    Write-Host "winget is missing. Install Node.js LTS from nodejs.org, then run this again." -ForegroundColor Red
    exit 1
  }
  winget install --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
  $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')
}
Write-Host ("   node " + (node --version))

Say "٢. بننزّل MeshCentral" "Step 2: MeshCentral"
$meshPath = Join-Path $env:APPDATA 'npm\node_modules\meshcentral'
if (-not (Test-Path $meshPath)) {
  npm install -g meshcentral
}
Write-Host ("   MeshCentral in " + $meshPath)

Say "٣. بنكتب إعدادات MeshCentral" "Step 3: MeshCentral settings"
$configPath = Join-Path $root 'config.json'
if (-not (Test-Path $configPath)) {
  # allowFraming: TechMap shows the screen inside its own page.
  # allowLoginToken: the login token that removes the second sign-in.
  # sessionsamesite none: without this the session cookie is not sent from inside an iframe on
  # another origin, and the window fails with "Unable to perform authentication" - tested and
  # fixed in the sandbox. It needs HTTPS, which the tunnel provides.
  # port 8080 on localhost only: the tunnel is the only way in, so the PC never listens on
  # the internet directly and the router needs no port forwarding.
  @'
{
  "settings": {
    "port": 8080,
    "aliasPort": 443,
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
      "certurl": ""
    }
  }
}
'@ | Set-Content -Encoding UTF8 $configPath
}
Write-Host ("   config: " + $configPath)

Say "٤. بنشغّل MeshCentral كخدمة ويندوز" "Step 4: MeshCentral as a Windows service"
Push-Location $meshPath
try {
  if (Get-Service -Name 'MeshCentral' -ErrorAction SilentlyContinue) {
    Write-Host "   الخدمة موجودة بالفعل" -ForegroundColor DarkGray
  } else {
    node . --install
  }
} finally {
  Pop-Location
}
Start-Sleep -Seconds 3
if (Get-Service -Name 'MeshCentral' -ErrorAction SilentlyContinue) {
  Get-Service -Name 'MeshCentral' | Format-Table Name, Status -AutoSize | Out-String | Write-Host
} else {
  Write-Host "   الخدمة ما اتعملتش. جرّب تشغّل MeshCentral يدويًا من المجلد." -ForegroundColor Yellow
  Write-Host "   The service was not created. MeshCentral can be started by hand from its folder." -ForegroundColor Yellow
}

Say "٥. بنفتح MeshCentral من نفس الجهاز للتأكد" "Step 5: check it answers locally"
$local = 'http://localhost:8080'
try {
  $probe = Invoke-WebRequest -Uri $local -UseBasicParsing -TimeoutSec 10
  Write-Host ("   " + $local + " answered " + $probe.StatusCode)
} catch {
  Write-Host ("   " + $local + " did not answer yet. Give it a minute, then check " + $local) -ForegroundColor Yellow
}

Say "٦. بنركّب Cloudflare Tunnel" "Step 6: Cloudflare Tunnel"
if (-not (Have 'cloudflared')) {
  if (Have 'winget') {
    winget install --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements --silent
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

if ($choice -eq '1') {
  Say "٧أ. نفق باسم ودومين ثابت" "Step 7a: named tunnel on your domain"
  Write-Host "هيفتح المتصفح تسجّل فيه دخول Cloudflare، وبعدها اكتب الدومين زي remote.example.com" -ForegroundColor DarkGray
  cloudflared tunnel login
  $tunnelName = 'techmap-remote'
  cloudflared tunnel create $tunnelName
  $hostName = Read-Host "اكتب الدومين الفرعي كامل (مثال: remote.example.com)"
  cloudflared tunnel route dns $tunnelName $hostName
  $cfConfig = Join-Path $env:USERPROFILE '.cloudflared\config.yml'
  @"
tunnel: $tunnelName
credentials-file: $env:USERPROFILE\.cloudflared\$tunnelName.json
ingress:
  - hostname: $hostName
    service: http://localhost:8080
  - service: http_status:404
"@ | Set-Content -Encoding UTF8 $cfConfig
  cloudflared service install
  $publicUrl = "https://$hostName"
} else {
  Say "٧ب. نفق تجربة ببلاش" "Step 7b: free quick tunnel"
  Write-Host "الرابط بيتغير كل مرة الجهاز يعمل restart، وده مقبول للتجربة." -ForegroundColor DarkGray
  Write-Host "Starting the tunnel in this window; copy the https://...trycloudflare.com address it prints." -ForegroundColor DarkGray
  Write-Host ""
  Write-Host "لما تنسخ الرابط، سيب النافذة دي مفتوحة وافتح TechMap في نافذة تانية." -ForegroundColor Cyan
  Start-Process -FilePath 'cloudflared' -ArgumentList 'tunnel','--url','http://localhost:8080' -NoNewWindow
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
Write-Host "الخطوة الأخيرة: من نفس شاشة MeshCentral نزّل MeshCentral Router لو عايز توصل" -ForegroundColor Cyan
Write-Host "لأجهزة تانية في شبكة العميل بـ RDP من غير agent عليها."
