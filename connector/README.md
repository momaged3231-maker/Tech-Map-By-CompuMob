# TechMap Connector (scaffold)

The Windows-side agent described in `../Documentation/16-DISCOVERY_CONNECTOR_SPEC.md`.

**Status: not compiled.** There is no .NET SDK in the environment this was written in, so
nothing here has been built or run. Treat it as a shape to compile on a machine with the SDK,
not as working software. What *is* true is the structure: discovery, matching, spooling and
the API client are plain C# with no Windows dependency, so the first `dotnet build` is a fair
test of them rather than a debugging session.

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

- **The SNMP adapter.** `ISnmpWalker` is the read-only contract; the class that speaks SNMP
  (SharpSnmpLib or equivalent) is a separate project with its own review, because that is
  where "we never write to a device" has to be true in code. Until it exists,
  `PendingSnmpWalkerFactory` throws instead of pretending to scan.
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
