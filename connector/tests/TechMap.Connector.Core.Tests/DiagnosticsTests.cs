using System.Text.Json;
using TechMap.Connector.Core.Control;
using TechMap.Connector.Core.Diagnostics;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The two documents the window reads, and the one verb it can send.
///
/// The window has no state of its own, so these shapes are the whole contract between it and
/// the service: if the service writes a field the window cannot read, the window shows a
/// blank where a fact should be.
/// </summary>
public sealed class DiagnosticsTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), $"techmap-diag-{Guid.NewGuid():N}");

    public DiagnosticsTests() => Directory.CreateDirectory(_directory);

    public void Dispose()
    {
        try
        {
            Directory.Delete(_directory, recursive: true);
        }
        catch (IOException)
        {
            // A temp directory that will not delete is not a test failure.
        }
    }

    [Fact]
    public void AStatusFileWrittenByTheServiceIsReadBack()
    {
        var written = """
            {"state":"send-failed","code":"VALIDATION_ERROR","spoolDepth":2,
             "oldestSpooledAt":"2026-12-25T00:35:37.6889864+00:00",
             "lastRunAt":"2026-12-25T00:35:37.6812114+00:00",
             "updatedAt":"2026-12-25T00:39:02.7206739+00:00",
             "detail":"400 BadRequest: property consentId should not exist",
             "apiBaseUrl":"https://techmapapi-production.up.railway.app"}
            """;
        File.WriteAllText(Path.Combine(_directory, "status.json"), written);

        var status = ConnectorStatus.Read(_directory);

        Assert.NotNull(status);
        Assert.Equal("send-failed", status!.State);
        Assert.Equal("VALIDATION_ERROR", status.Code);
        Assert.Equal(2, status.SpoolDepth);
        Assert.Contains("consentId", status.Detail);
        Assert.Equal("https://techmapapi-production.up.railway.app", status.ApiBaseUrl);
    }

    [Fact]
    public void AStatusFileFromAnOlderAgentStillReads()
    {
        // The fields the tray has always written, and nothing else: an upgrade must not blank
        // the window on a machine that has not restarted its service yet.
        File.WriteAllText(
            Path.Combine(_directory, "status.json"),
            """{"state":"idle","code":null,"spoolDepth":0,"oldestSpooledAt":null,"lastRunAt":null,"updatedAt":"2026-12-25T00:35:37+00:00"}""");

        var status = ConnectorStatus.Read(_directory);

        Assert.NotNull(status);
        Assert.Equal("idle", status!.State);
        Assert.Null(status.Detail);
        Assert.Null(status.ApiBaseUrl);
    }

    [Fact]
    public void NoFilesAtAllIsNotAnException()
    {
        Assert.Null(ConnectorStatus.Read(_directory));
        Assert.Null(LastScan.Read(_directory));
    }

    [Fact]
    public void TheLastScanCarriesTheDevicesAndTheirEvidence()
    {
        var scan = new LastScan(
            DateTimeOffset.Parse("2026-12-25T00:35:24Z"),
            DateTimeOffset.Parse("2026-12-25T00:35:37Z"),
            HostsProbed: 254,
            HostsResponding: 12,
            DevicesIdentified: 12,
            Errors: 0,
            Subnets: new[] { "10.0.0.0/24" },
            Devices: new[]
            {
                new LastScanDevice("10.0.0.1", "3c:7c:3f:11:22:33", "core-switch", "Cisco", "2960S", "snmp", true),
                new LastScanDevice("10.0.0.7", "aa:bb:cc:dd:ee:07", null, null, null, "arp", false),
            });

        var path = LastScan.PathFor(_directory);
        File.WriteAllText(path, JsonSerializer.Serialize(scan, new JsonSerializerOptions(JsonSerializerDefaults.Web)));

        var read = LastScan.Read(_directory);

        Assert.NotNull(read);
        Assert.Equal(254, read!.HostsProbed);
        Assert.Equal(2, read.Devices.Count);
        Assert.Equal("core-switch", read.Devices[0].DisplayName);
        Assert.Equal("SNMP", read.Devices[0].FoundBy);
        Assert.Equal("device at 10.0.0.7", read.Devices[1].DisplayName);
        Assert.Equal("ARP cache", read.Devices[1].FoundBy);
        Assert.False(read.Devices[1].AnsweredIcmp);
    }

    [Fact]
    public void TheWindowShowsTheLadderNameAndTypeAndHowTheyWereFound()
    {
        var scan = new LastScan(
            DateTimeOffset.Parse("2026-12-26T17:35:28Z"),
            DateTimeOffset.Parse("2026-12-26T17:35:28Z"),
            HostsProbed: 254,
            HostsResponding: 19,
            DevicesIdentified: 1,
            Errors: 0,
            Subnets: new[] { "10.0.0.0/24" },
            Devices: new[]
            {
                new LastScanDevice(
                    "10.0.0.109", "00:17:c8:63:fb:82", null, null, null, "icmp+arp", true,
                    Name: "Kyocera TASKalfa 4052ci", Type: "Printer",
                    Methods: new[] { "ping and ARP", "mDNS", "WS-Discovery" }),
            });

        var path = LastScan.PathFor(_directory);
        File.WriteAllText(path, JsonSerializer.Serialize(scan, new JsonSerializerOptions(JsonSerializerDefaults.Web)));

        var read = LastScan.Read(_directory);

        Assert.NotNull(read);
        Assert.Equal("Kyocera TASKalfa 4052ci (Printer)", read!.Devices[0].DisplayName);
        Assert.Equal("ping and ARP, mDNS, WS-Discovery", read.Devices[0].FoundBy);
    }

    [Fact]
    public void ATypeAloneNamesAnUnnamedDevice()
    {
        var device = new LastScanDevice(
            "10.0.0.84", "e4:e6:6c:35:d4:9a", null, null, null, "icmp+arp", true,
            Type: "Camera", Methods: new[] { "ping and ARP", "WS-Discovery" });

        Assert.Equal("Camera", device.DisplayName);
        Assert.Equal("ping and ARP, WS-Discovery", device.FoundBy);
    }

    [Theory]
    [InlineData("enrolled", "enrolled, no scan yet")]
    [InlineData("scanning", "scanning now")]
    [InlineData("send-failed", "found devices but could not send them")]
    [InlineData("stopped", "stopped: needs attention")]
    [InlineData(null, "the service has not reported yet")]
    public void EveryStateHasAWordForIt(string? state, string expected)
    {
        Assert.Equal(expected, ConnectorState.Describe(state));
    }

    [Theory]
    [InlineData("SCAN", true)]
    [InlineData(" scan ", true)]
    [InlineData("scan", true)]
    [InlineData("SCAN-NOW", false)]
    [InlineData("STOP", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void ThePipeAcceptsOneWordAndNothingElse(string? line, bool expected)
    {
        // The pipe can only ask for a scan: everything with more consequence goes through the
        // service control manager or the files, where Windows decides who may do it.
        Assert.Equal(expected, ControlPipe.IsScanRequest(line));
    }
}
