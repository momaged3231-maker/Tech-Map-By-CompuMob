using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class ObservationProvenanceTests
{
    private static ObservedValue Value(string field, string value, DiscoveryMethod method, string? detail = null) => new()
    {
        Field = field,
        Value = value,
        Source = EvidenceSource.Observed,
        Method = method,
        Detail = detail,
    };

    [Fact]
    public void A_value_is_stored_with_the_probe_that_produced_it()
    {
        var fields = ObservationProvenance.Apply(
            new Dictionary<string, string?>(),
            new[] { Value("model", "EPSON TM-T88VI", DiscoveryMethod.Mdns, "_ipp._tcp TXT") });

        Assert.Equal("EPSON TM-T88VI", fields["model"]);
        Assert.Equal("observed", fields["model.source"]);
        Assert.Equal("mdns", fields["model.method"]);
        Assert.Equal("_ipp._tcp TXT", fields["model.detail"]);
    }

    [Fact]
    public void An_inferred_value_says_inferred_and_is_not_written_as_a_plain_fact()
    {
        var fields = ObservationProvenance.Apply(
            new Dictionary<string, string?>(),
            new[]
            {
                new ObservedValue
                {
                    Field = "looks like a printer",
                    Value = "likely",
                    Source = EvidenceSource.Inferred,
                    Method = DiscoveryMethod.PortProbe,
                    Detail = "open 9100",
                },
            });

        Assert.Equal("inferred", fields["looks like a printer.source"]);
        Assert.Contains("inferred by a port probe", fields["evidence"]);
    }

    [Fact]
    public void The_first_answer_for_a_field_keeps_the_plain_key()
    {
        var fields = ObservationProvenance.Apply(
            new Dictionary<string, string?>(),
            new[]
            {
                Value("name", "FRONT DESK RECEIPT", DiscoveryMethod.Ssdp),
                Value("name", "EPSON1234", DiscoveryMethod.Mdns),
            });

        Assert.Equal("FRONT DESK RECEIPT", fields["name"]);
        Assert.Equal("ssdp", fields["name.method"]);
        Assert.Contains("EPSON1234", fields["evidence"]);
    }

    [Fact]
    public void A_field_the_run_already_set_is_not_overwritten()
    {
        var fields = new Dictionary<string, string?> { ["model"] = "from SNMP" };

        ObservationProvenance.Apply(fields, new[] { Value("model", "EPSON TM-T88VI", DiscoveryMethod.Ssdp) });

        Assert.Equal("from SNMP", fields["model"]);
        Assert.Equal("ssdp", fields["model.method"]);
    }

    [Fact]
    public void A_null_seeded_field_is_filled_by_the_ladder_value()
    {
        var fields = new Dictionary<string, string?> { ["vendor"] = null, ["model"] = null, ["sysName"] = null };

        ObservationProvenance.Apply(fields, new[]
        {
            Value("vendor", "HUAWEI TECHNOLOGIES CO.,LTD", DiscoveryMethod.MacOui, "8C:0D:76"),
            Value("name", "router-1", DiscoveryMethod.ReverseDns),
        });

        Assert.Equal("HUAWEI TECHNOLOGIES CO.,LTD", fields["vendor"]);
        Assert.Equal("router-1", fields["name"]);
        Assert.Null(fields["sysName"]);
    }

    [Fact]
    public void The_evidence_line_reads_as_a_person_would_say_it()
    {
        var fields = ObservationProvenance.Apply(
            new Dictionary<string, string?>(),
            new[] { Value("model", "EPSON TM-T88VI", DiscoveryMethod.Ssdp, "its UPnP description") });

        Assert.Equal("model: EPSON TM-T88VI (observed by SSDP: its UPnP description)", fields["evidence"]);
    }

    [Fact]
    public void No_values_leaves_the_fields_exactly_as_they_were()
    {
        var fields = new Dictionary<string, string?> { ["sysName"] = "CAM-01" };

        ObservationProvenance.Apply(fields, Array.Empty<ObservedValue>());

        Assert.Single(fields);
        Assert.False(fields.ContainsKey("evidence"));
    }
}
