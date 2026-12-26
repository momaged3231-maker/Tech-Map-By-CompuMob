using TechMap.Connector.Core.Diagnostics;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// What the status file says after a pass, and what a heartbeat built from it therefore says.
///
/// The sequence that matters is a failure followed by a success: the connector wrote the
/// previous state back on the way out of a successful pass and cleared only the reason, so a
/// machine that had one bad minute reported "the last pass failed" for fourteen hours with
/// nothing attached to it. These tests are that sequence, in order.
/// </summary>
public sealed class PassOutcomeTests
{
    [Fact]
    public void AFailureKeepsItsCodeAndItsSentence()
    {
        var failed = PassOutcome.Failure(
            "CONSENT_EXPIRED",
            "This site is not allowed to be scanned",
            spoolDepth: 3,
            oldestSpooledAt: null,
            lastRunAt: null,
            apiBaseUrl: "https://api.example");

        Assert.Equal("error", failed.State);
        Assert.Equal("CONSENT_EXPIRED", failed.Code);
        Assert.Equal("This site is not allowed to be scanned", failed.Detail);
        Assert.Equal(3, failed.SpoolDepth);
    }

    [Fact]
    public void ASuccessAfterAFailureSaysIdleWithNothingAttached()
    {
        var failed = PassOutcome.Failure(
            "CONSENT_EXPIRED",
            "This site is not allowed to be scanned",
            spoolDepth: 3,
            oldestSpooledAt: null,
            lastRunAt: null,
            apiBaseUrl: "https://api.example");

        var recovered = PassOutcome.Success(
            spoolDepth: 0,
            oldestSpooledAt: null,
            lastRunAt: failed.LastRunAt,
            apiBaseUrl: "https://api.example");

        Assert.Equal("idle", recovered.State);
        Assert.Null(recovered.Code);
        Assert.Null(recovered.Detail);
        Assert.Equal(0, recovered.SpoolDepth);
    }

    [Fact]
    public void ALastScanCarriesTheRunItCameFromAndWhatItFound()
    {
        var scan = new LastScan(
            DateTimeOffset.Parse("2026-12-26T13:00:00Z"),
            DateTimeOffset.Parse("2026-12-26T13:00:13Z"),
            HostsProbed: 254,
            HostsResponding: 12,
            DevicesIdentified: 12,
            Errors: 0,
            Subnets: ["10.20.20.0/24"],
            Devices: [],
            RunKey: "run-2026-12-26-1300");

        Assert.Equal("run-2026-12-26-1300", scan.RunKey);
        Assert.Equal(12, scan.DevicesIdentified);
    }
}
