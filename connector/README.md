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

## What is deliberately missing

- **A compiled SNMP adapter.** `src/TechMap.Connector.Snmp` speaks SNMP through
  SharpSnmpLib and is wired into the service, but it has never been compiled: it was written
  where no .NET SDK exists. The connector CI job (`.github/workflows/connector.yml`, Windows)
  is what turns that into a real build, and its first run is expected to find small mistakes
  in the library calls.
- **The installer.** Enrollment codes, service registration and the update path are described
  in the specification, not implemented here.
- **The server side.** `/api/v1/connector/*`, the token table, consents, runs, observations and
  candidates are proposed in §12 of the specification and are not in this repository yet.
- **A solution file.** Add one when the projects are real; a hand-written one with invented
  GUIDs would be a trap.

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
