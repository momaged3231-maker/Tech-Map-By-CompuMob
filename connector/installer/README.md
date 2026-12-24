# The connector installer

One MSI: the Windows service, the tray, and the Start menu and startup entries. It asks for
nothing. Enrolling the machine is a separate, deliberate act done from the tray.

## Building it

Needs the .NET 8 SDK and the WiX tool:

```powershell
dotnet tool install --global wix --version 5.0.2

# Two single-file executables: one file each, so the installer has nothing to harvest.
dotnet publish src/TechMap.Connector.Service/TechMap.Connector.Service.csproj -c Release -r win-x64 `
  --self-contained -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true `
  -p:DebugType=none -o ../artifacts/connector/service
dotnet publish src/TechMap.Connector.Tray/TechMap.Connector.Tray.csproj -c Release -r win-x64 `
  --self-contained -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true `
  -p:DebugType=none -o ../artifacts/connector/tray

New-Item -ItemType Directory -Force installer/payload | Out-Null
Copy-Item ../artifacts/connector/service/TechMap.Connector.Service.exe installer/payload/
Copy-Item ../artifacts/connector/tray/TechMap.Connector.Tray.exe installer/payload/
Copy-Item ../artifacts/connector/service/appsettings.json installer/payload/

# From the repository root: WiX resolves the payload paths against the working directory,
# not against the .wxs, so the sources are named from the root.
cd ..
wix build connector/installer/TechMap.Connector.Installer.wxs -arch x64 -o artifacts/TechMap.Connector.msi
```

CI does exactly this on a Windows runner (`.github/workflows/connector.yml`) and uploads the
MSI as an artifact. That build is the first thing that has ever compiled the `.wxs`.

## Installing it

Silent, from a script:

```powershell
msiexec /i TechMap.Connector.msi /qn
```

One property, optional:

| Property | Default | Meaning |
| --- | --- | --- |
| `INSTALLFOLDER` | `C:\Program Files\TechMap Connector` | Where the binaries go |

The service is installed as LocalSystem and is not started by the installer. It refuses to run
until the machine is enrolled - it needs a site id and a token, and a fresh install has
neither - so starting it during the install could only fail, and a failed start is what the
installer reports as "Service failed to start. Verify that you have sufficient privileges to
start system services". Install, then enrol, then start it.

## After installing

1. Enrol the machine. The easy way is the tray's "Enrol this machine": it asks which server
   this machine reports to (prefilled with the address the installer shipped, which is the
   production API) and then opens a console window for the code. The code is not echoed as
   you type it - stars appear instead - and Enter submits it. From a script:
   `TechMap.Connector.Service.exe enroll --api https://techmapapi-production.up.railway.app`,
   then type the code when it asks.
2. Start the service: `sc start TechMapConnector`, or open Services and start **TechMap
   Connector**, or reboot - it is set to start automatically. The tray does not start it yet.
3. The tray shows what the service is doing. It reads the service's status file and nothing
   else.

A named account with a password is not supported yet: the password would have to travel as a
property, which means a command line, which means a credential in a log. That is a decision for
a person, not a default.

## After installing: enrol the machine

The installer leaves the machine enrolled in nothing, on purpose. Someone with an enrollment
code - issued from the site's Connector panel in the web app - right-clicks the tray icon and
chooses **Enrol this machine...**. That opens a console, asks for the code with the echo off,
writes the token with DPAPI at machine scope, and writes the site id into
`%ProgramData%\TechMap\Connector\settings.json`. The tray tooltip then stops saying "not
enrolled".

If the code is wrong, already used, or the server cannot be reached, the console says which, in
one sentence, and the tray tooltip repeats the reason.

## Pointing a machine at a different API

Say so when enrolling; nothing in Program Files has to be edited:

```powershell
& "C:\Program Files\TechMap Connector\TechMap.Connector.Service.exe" enroll --api https://api.example.com
```

That writes the address into `%ProgramData%\TechMap\Connector\settings.json` (which wins over
the shipped `appsettings.json` and survives an upgrade), then enrols. The shipped file is only a
default, so the MSI can be built once and used everywhere.

## What is not proven

- The `.wxs` has never been compiled where it was written. The first `wix build` is on CI.
- Nothing here has been installed on Windows. The service registration, the shortcuts, the
  startup entry and the silent install are all authored, not exercised.
- Uninstall keeps `%ProgramData%\TechMap\Connector` (the token and any unsent spool) unless it is
  removed by hand. That is deliberate for a reinstall, and it means a machine that is being
  retired needs the folder deleted separately.
