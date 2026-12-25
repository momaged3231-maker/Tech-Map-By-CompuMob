using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class ObservedValueTests
{
    private static ObservedValue Value(EvidenceSource source, DiscoveryMethod method, string? detail = null) => new()
    {
        Field = "model",
        Value = "Epson TM-T88VI",
        Source = source,
        Method = method,
        Detail = detail,
    };

    [Fact]
    public void An_observed_value_says_which_probe_saw_it()
    {
        var text = Value(EvidenceSource.Observed, DiscoveryMethod.Mdns, "_ipp._tcp TXT ty").Describe();

        Assert.Equal("Epson TM-T88VI (observed by mDNS: _ipp._tcp TXT ty)", text);
    }

    [Fact]
    public void An_inferred_value_never_reads_as_an_observed_one()
    {
        var observed = Value(EvidenceSource.Observed, DiscoveryMethod.MacOui).Describe();
        var inferred = Value(EvidenceSource.Inferred, DiscoveryMethod.MacOui).Describe();

        Assert.NotEqual(observed, inferred);
        Assert.Contains("inferred", inferred);
        Assert.DoesNotContain("observed", inferred);
    }

    [Fact]
    public void A_documented_value_says_it_was_not_read_from_this_device()
    {
        var text = Value(EvidenceSource.Documented, DiscoveryMethod.HttpTitle).Describe();

        Assert.Contains("not read from this device", text);
    }

    [Fact]
    public void An_open_port_is_described_as_a_port_probe_not_as_a_confirmed_type()
    {
        var text = Value(EvidenceSource.Observed, DiscoveryMethod.PortProbe, "9100 open").Describe();

        Assert.Contains("a port probe", text);
        Assert.Contains("9100 open", text);
    }

    [Fact]
    public void The_new_methods_keep_the_existing_ones_where_they_were()
    {
        // Stored values are these numbers; renumbering them would relabel history.
        Assert.Equal(0, (int)DiscoveryMethod.Snmp);
        Assert.Equal(3, (int)DiscoveryMethod.IcmpAndArp);
        Assert.Equal(4, (int)DiscoveryMethod.WsDiscovery);
        Assert.Equal(12, (int)DiscoveryMethod.MacOui);
    }
}
