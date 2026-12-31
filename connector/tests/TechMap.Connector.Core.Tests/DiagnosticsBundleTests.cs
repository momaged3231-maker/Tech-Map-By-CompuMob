using TechMap.Connector.Core.Diagnostics;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class DiagnosticsBundleTests
{
    private static DiagnosticsInput Input(params string[] logLines) => new(
        AgentVersion: "1.2.0.0",
        MachineName: "TILL-PC",
        OsVersion: "Microsoft Windows NT 10.0.19045.0",
        ServiceState: "idle",
        ApiBaseUrl: "https://techmapapi-production.up.railway.app",
        SpoolDepth: 2,
        OldestSpooledAt: DateTimeOffset.Parse("2026-12-31T00:00:00Z"),
        Status: new ConnectorStatus("send-failed", "SEND_FAILED", 2, null, null, DateTimeOffset.UtcNow, "503 Service Unavailable"),
        LastScan: new LastScan(
            DateTimeOffset.Parse("2026-12-31T00:10:00Z"),
            DateTimeOffset.Parse("2026-12-31T00:12:00Z"),
            254,
            23,
            21,
            1,
            new[] { "10.0.0.0/24" },
            new[]
            {
                new LastScanDevice("10.0.0.5", "AA:BB:CC:DD:EE:FF", "lobby-cam", "Hikvision", "DS-2CD", "snmp", true),
            },
            "run-1"),
        LogLines: logLines,
        CapturedAt: DateTimeOffset.Parse("2026-12-31T00:20:00Z"));

    [Fact]
    public void TheBundleCarriesTheVersionsTheLastScanAndTheReason()
    {
        var bundle = DiagnosticsBundle.Build(Input("one", "two"));

        Assert.Equal("1.2.0.0", bundle.Summary["agentVersion"]);
        Assert.Equal(2, bundle.Summary["logLines"]);
        Assert.Equal("send-failed", bundle.Summary["state"]);

        var lastScan = Assert.IsType<Dictionary<string, object?>>(bundle.Payload["lastScan"]);
        Assert.Equal(21, lastScan["devicesIdentified"]);
        var devices = Assert.IsType<List<object?>>(lastScan["devices"]);
        Assert.Single(devices);
    }

    [Fact]
    public void ASiteTokenInALogLineIsMaskedRatherThanForwarded()
    {
        var bundle = DiagnosticsBundle.Build(
            Input("GET /api/v1/connector/handshake with Authorization: Bearer tm_site_abcdefghijklmnopqrstuvwxyz012345"));

        var log = Assert.IsType<List<string>>(bundle.Payload["log"]);
        Assert.DoesNotContain("tm_site_abcdefghijklmnopqrstuvwxyz012345", string.Join("\n", log), StringComparison.Ordinal);
        Assert.Contains("tm_site_[redacted]", log[0], StringComparison.Ordinal);
    }

    [Fact]
    public void TheBundleNeverGrowsPastTheLogCap()
    {
        var lines = Enumerable.Range(0, DiagnosticsBundle.MaxLogLines + 50).Select(index => $"line {index}").ToArray();
        var bundle = DiagnosticsBundle.Build(Input(lines));

        var log = Assert.IsType<List<string>>(bundle.Payload["log"]);
        Assert.Equal(DiagnosticsBundle.MaxLogLines, log.Count);
    }

    [Fact]
    public void AMachineThatNeverScannedSaysSoInsteadOfInventingAScan()
    {
        var input = Input() with { LastScan = null, Status = null };
        var bundle = DiagnosticsBundle.Build(input);

        Assert.Null(bundle.Payload["lastScan"]);
        Assert.Null(bundle.Summary["devicesIdentified"]);
    }
}
