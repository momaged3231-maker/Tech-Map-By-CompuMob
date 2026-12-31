# TechMap Connector (scaffold)

The Windows-side agent described in `../Documentation/16-DISCOVERY_CONNECTOR_SPEC.md`.

**Status: not compiled here.** There is no .NET SDK in the environment this was written in, so
nothing in this folder has been built or run by the author. The GitHub Actions job in
`.github/workflows/connector.yml` builds and tests it on windows-latest on every change under
`connector/`, which is where the real answer comes from. What *is* true is the structure:
discovery, matching, spooling and the API client are plain C# with no Windows dependency, so
the tests run anywhere the SDK exists.

## Layout

```
connector/
  Directory.Build.props              shared settings: nullable on, warnings are errors
  src/
    TechMap.Connector.Core/          no packages, no Windows: the logic
      Model/                         DiscoveredDevice, ObservedInterface, ObservedNeighbour
      Discovery/                     ISnmpWalker (read-only by interface), SubnetScope,
                                     DeviceIdentifier, DiscoveryRun
      Matching/                      CandidateMatcher and the field-level diff
      Api/                           the connector endpoints, the retry policy, the client
      Spool/                         ISpoolStore and a file-backed spool
      Config/                        ConnectorSettings and its validation
    TechMap.Connector.Snmp/          the SNMP adapter: SharpSnmpLib, Get and Walk only
    TechMap.Connector.Service/       the Windows Service: token store (DPAPI), worker, status
    TechMap.Connector.Tray/          the tray icon: reads the status file, nothing else
  tests/
    TechMap.Connector.Core.Tests/    xunit, no network and no Windows required
```

## Build and test

```
dotnet build src/TechMap.Connector.Core
dotnet test tests/TechMap.Connector.Core.Tests
dotnet build src/TechMap.Connector.Service
dotnet build src/TechMap.Connector.Tray
```

The last two need Windows: the service uses DPAPI and the Windows Service host, the tray uses
WinForms. The first two do not.

## Getting the installer

You do not build the MSI on a technician's machine. Every change under `connector/` runs
`.github/workflows/connector.yml` on a Windows runner, and that workflow builds and tests the
projects, publishes the service and the tray for win-x64 as self-contained single files, and
packages both - with `appsettings.json` - into `TechMap.Connector.msi`, uploaded as a build
artifact.

To install it: open the latest green run of **Connector CI** in the repository's Actions tab,
download the `TechMap.Connector.msi` artifact, and run
`msiexec /i TechMap.Connector.msi /qn`. Then enrol the machine from the tray: it asks which
server to report to (prefilled with the production API, so a normal install just presses
Continue) and then for the enrollment code, which is echoed as it is typed so a slip is
visible. The installer copies the two executables to Program
Files, registers the service (stopped), and puts the tray in the Start menu and the
all-users Startup folder. Start the service after enrolment (from the connector window or
Services) or reboot. Enrolling the machine stays a separate act, done from the tray,
because the person with the enrollment code is standing at the machine.

The address it asks for is the server alone, e.g. `https://techmapapi-production.up.railway.app`:
the agent appends `/api/v1/connector/enroll` itself, so an address carrying `/api` or `/api/v1`
posts to a doubled path and the server answers 404. The enroll command prints the URL it will
post to before it asks for the code. When an enrollment fails, right-click the tray icon and
choose **Why the last attempt failed...**: it shows the sentence, the address the machine used
and the server's own message, and the tooltip says the reason in five words.

`installer/README.md` has the same steps written out for building it by hand.

### When it misbehaves

The service has no console, so its log goes to the Windows event log: Event Viewer -> Windows
Logs -> Application, source **TechMap Connector**. `%ProgramData%\TechMap\Connector\status.json`
is the other half - the tray reads it, and it says what the agent last did and why. The Service
Control Manager's own entries (7000, 7001, 7031, 7034) are where a service that failed before it
could log anything shows up.

### The connector window

The Start menu entry opens `TechMap.Connector.Ui.exe`: one window that shows what the agent
found and lets a person act on it, so nothing has to be read out of a console or a JSON file.

- The dark rail carries the state: whether the agent is enrolled, whether the service is
  running, the API address, the ranges it may scan, and what is waiting in the spool.
- The last scan, with the addresses probed, the ones that answered, and the devices reported.
- The device list: address, MAC, name, and how each was found (SNMP, ping, ARP cache, or both).
- The agent's own log lines, read from the Windows event log.
- **Scan now**, which asks the running service over a named pipe rather than restarting it.

The window holds no state of its own: everything is read from `status.json`, `last-scan.json`
and Windows every five seconds, so closing it changes nothing and reopening it cannot show a
stale claim. It runs unelevated - the pipe's only verb is "scan", so looking at the agent and
asking for a scan need no administrator rights.

### What a scan does

1. **Ping and ARP first.** Every address in the site's consented ranges is probed with an ICMP
echo, bounded by `MaxConcurrentDevices` and `MaxPacketsPerSecond`; network and broadcast
addresses are skipped. Then the machine's own ARP table is read (`arp -a`, parsed by
`ArpTableParser`: entries are matched by address and MAC, never by a column heading, so a
Windows UI in another language reads the same). Every address inside the ranges that answered
a ping, or that the ARP cache knows, becomes a candidate carrying its address, its MAC when
known, whether it answered ICMP, and how it was found.
2. **SNMP is enrichment.** The walk then runs only against addresses that answered the ping,
to add the name, interfaces, addresses, LLDP neighbours and serial number. A device that never
speaks SNMP is still reported; it simply has less to say about itself.

What it cannot do: it marks nothing online or offline, it does not sweep IPv6 ranges, and a
device that blocks ICMP and is absent from the ARP cache is not found at all.

### SNMP credentials, which are optional

The community string lives on the machine that runs the agent and is never sent to the API.
Set it once, as an administrator:

```
& 'C:\Program Files\TechMap Connector\TechMap.Connector.Service.exe' snmp-config
```

It asks for the version (`2c`) and the community string, which is not echoed, and writes
`%ProgramData%\TechMap\Connector\snmp.json` protected with DPAPI at `LocalMachine` scope.
Without that file the tray says "SNMP credentials are not set", the walk is skipped, and the
sweep still runs and still reports what it found. A scan covers the site's consented ranges, so
a site with no range allowed, or a range that is not this machine's network, finds nothing.

## What is deliberately missing

- **A solution file.** Add one when the projects are real; a hand-written one with invented
  GUIDs would be a trap.
- **A service account with a password.** `ServiceInstall` would have to take the password as a
  property, which means a command line, which means a credential in a log. That is a decision
  to take deliberately, not a default to slip in.
- **Automatic updates on a schedule.** The agent updates when the server tells it to
  (ADR-0038), never on its own initiative: there is no polling of GitHub and no "latest wins"
  rule. That is deliberate - an agent that installs whatever it finds is an agent nobody can
  reason about.

## The rules this scaffold is built around

1. **Read-only.** `ISnmpWalker` has no Set method, so a write to a device is not something a
   caller can do by accident.
2. **Consent first.** A run refuses every address outside the consented ranges, and reports
   the refusal with the run.
3. **Nothing is silently lost.** The spool drops the oldest when it must, and hands back a gap
   record that travels with the next run.
4. **Nothing is auto-accepted.** Matching produces a candidate and a diff; a person decides.
5. **Stop when told.** A revoked token, an expired consent or a too-old agent ends the retry
   loop instead of hammering the API.

## Being told what to do (ADR-0038)

The agent checks in with the server every pass (about 30 seconds) and asks one question:
anything for me? The answer is at most one order, and four kinds exist:

| Kind | What it does | Reported as |
| --- | --- | --- |
| `scan` | starts a discovery run now | succeeded, "scan requested" |
| `report` | uploads a diagnostic bundle: versions, log tail, last scan, last error | succeeded with the report size |
| `restart` | stops and starts the service through a detached `cmd` (it cannot restart itself) | succeeded before the service goes down |
| `update` | downloads the build, checks its SHA-256, then runs the installer detached | succeeded with the version being installed |

Every order is verified before anything acts on it: the kind must be one this build knows, the
signature must verify with this machine's key (`command-key.dat`, DPAPI machine scope, issued
once by the server), and the order must not have expired. A refusal is reported with its reason
rather than ignored.

Nothing is downloaded from a URL the order does not carry inside its signature, and a download
whose hash does not match is deleted and reported, never run.

What a person does: install the MSI once, enrol with a code from the site's Connector page, and
from then on the panel drives it.
