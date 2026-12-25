using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class PortProbeTests
{
    [Fact]
    public void An_open_receipt_printer_port_is_recorded_as_evidence_and_nothing_more()
    {
        var evidence = PortProbe.Inspect(new[] { 9100 }, null);

        Assert.True(evidence.LooksLikeAPrinter);
        var inference = Assert.Single(evidence.Values, v => v.Field == "looks like a printer");
        Assert.Equal(EvidenceSource.Inferred, inference.Source);
        Assert.Contains("Nothing on the device has confirmed it yet", evidence.Sentence);
    }

    [Fact]
    public void The_open_port_itself_is_observed_and_says_which_port()
    {
        var evidence = PortProbe.Inspect(new[] { 631, 9100 }, null);

        var ports = evidence.Values.Where(v => v.Field == "open port").ToList();
        Assert.Equal(2, ports.Count);
        Assert.All(ports, port => Assert.Equal(EvidenceSource.Observed, port.Source));
        Assert.All(ports, port => Assert.Equal(DiscoveryMethod.PortProbe, port.Method));
        Assert.Contains(ports, port => port.Value == "9100");
    }

    [Fact]
    public void A_port_that_is_not_a_printer_port_is_not_counted()
    {
        var evidence = PortProbe.Inspect(new[] { 22, 80, 443 }, null);

        Assert.False(evidence.LooksLikeAPrinter);
        Assert.Empty(evidence.Values);
        Assert.Equal("No printer port answered.", evidence.Sentence);
    }

    [Fact]
    public void The_vendor_is_repeated_but_never_invented()
    {
        var withVendor = PortProbe.Inspect(new[] { 9100 }, "Seiko Epson");
        var without = PortProbe.Inspect(new[] { 9100 }, null);

        Assert.Contains("Seiko Epson", withVendor.Sentence);
        Assert.DoesNotContain("MAC prefix", without.Sentence);
    }

    [Fact]
    public void No_port_open_means_no_inference_at_all()
    {
        var evidence = PortProbe.Inspect(Array.Empty<int>(), "Seiko Epson");

        Assert.False(evidence.LooksLikeAPrinter);
        Assert.DoesNotContain(evidence.Values, v => v.Field == "looks like a printer");
    }
}
