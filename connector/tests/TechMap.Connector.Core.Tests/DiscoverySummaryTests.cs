using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class DiscoverySummaryTests
{
    private static ObservedValue Value(string field, string value, DiscoveryMethod method, EvidenceSource source = EvidenceSource.Observed) => new()
    {
        Field = field,
        Value = value,
        Source = source,
        Method = method,
        Detail = null,
    };

    private static LadderDevice Printer(string address, string? name, string? model, params DiscoveryMethod[] methods) => new()
    {
        Address = address,
        Name = name,
        Model = model,
        Values = methods.Length == 0
            ? new[] { Value("type", "Printer", DiscoveryMethod.Mdns) }
            : methods.Select(method => Value("type", "Printer", method)).ToArray(),
    };

    [Fact]
    public void A_scan_with_no_printers_says_so_rather_than_nothing()
    {
        var summary = DiscoverySummary.Of(new[] { Printer("10.0.0.5", null, null) is var _ ? new LadderDevice { Address = "10.0.0.5" } : new LadderDevice { Address = "10.0.0.5" } });

        Assert.Empty(summary.Printers);
        Assert.StartsWith("No printers found.", summary.Sentence);
    }

    [Fact]
    public void Each_printer_gets_a_line_with_its_name_model_and_how_it_was_found()
    {
        var summary = DiscoverySummary.Of(new[]
        {
            Printer("10.0.0.31", "FRONT DESK RECEIPT", "EPSON TM-T88VI", DiscoveryMethod.Mdns, DiscoveryMethod.Ssdp),
        });

        var line = Assert.Single(summary.PrinterLines);
        Assert.Contains("FRONT DESK RECEIPT", line);
        Assert.Contains("EPSON TM-T88VI", line);
        Assert.Contains("found by mDNS and SSDP", line);
    }

    [Fact]
    public void A_printer_that_only_a_port_probe_found_is_counted_and_says_what_is_missing()
    {
        var device = new LadderDevice
        {
            Address = "10.0.0.55",
            Values = new[]
            {
                Value("looks like a printer", "likely", DiscoveryMethod.PortProbe, EvidenceSource.Inferred),
            },
        };

        var summary = DiscoverySummary.Of(new[] { device });

        var line = Assert.Single(summary.PrinterLines);
        Assert.Contains("no name", line);
        Assert.Contains("found by a port probe", line);
        Assert.Contains("1 printer found", summary.Sentence);
        Assert.Contains("published no name", summary.Sentence);
    }

    [Fact]
    public void Other_devices_are_counted_separately_from_printers()
    {
        var summary = DiscoverySummary.Of(new[]
        {
            Printer("10.0.0.31", "RECEIPT", "TM-T88VI"),
            new LadderDevice { Address = "10.0.0.40", Name = "LOBBY CAMERA" },
            new LadderDevice { Address = "10.0.0.41" },
        });

        Assert.Single(summary.Printers);
        Assert.Equal(2, summary.Others);
        Assert.Equal(1, summary.Unnamed);
        Assert.Contains("1 other device answered", summary.Sentence);
        Assert.Contains("1 device stayed unnamed", summary.Sentence);
    }
}
