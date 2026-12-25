using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class SnmpIdentityTests
{
    [Fact]
    public void A_printer_that_publishes_its_own_name_gives_that_name_first()
    {
        var objects = new Dictionary<string, string>
        {
            [SnmpObjects.PrinterName] = "FRONT DESK RECEIPT",
            [SnmpObjects.SysName] = "EPSON1234",
        };

        var values = SnmpIdentity.Read(objects);

        var names = values.Where(v => v.Field == "name").Select(v => v.Value).ToList();
        Assert.Equal("FRONT DESK RECEIPT", names[0]);
        Assert.Contains("EPSON1234", names);
    }

    [Fact]
    public void Everything_read_is_observed_and_says_which_object_it_came_from()
    {
        var values = SnmpIdentity.Read(new Dictionary<string, string> { [SnmpObjects.SysName] = "CAM-01" });

        var value = Assert.Single(values);
        Assert.Equal(EvidenceSource.Observed, value.Source);
        Assert.Equal(DiscoveryMethod.Snmp, value.Method);
        Assert.Equal("sysName", value.Detail);
    }

    [Fact]
    public void A_model_in_free_text_is_not_a_model()
    {
        // sysDescr often reads like this. Pulling the model out of it would be a guess, and a
        // guess shown as a model is the kind of thing a technician repeats to a customer.
        var objects = new Dictionary<string, string>
        {
            [SnmpObjects.SysDescr] = "EPSON TM-T88VI Receipt Printer ver 1.02",
        };

        var values = SnmpIdentity.Read(objects);

        Assert.Null(SnmpIdentity.Model(objects));
        Assert.DoesNotContain(values, v => v.Field == "model");
        Assert.Contains(values, v => v.Field == "description" && v.Value.StartsWith("EPSON TM-T88VI", StringComparison.Ordinal));
    }

    [Fact]
    public void A_multiline_description_is_kept_to_its_first_line()
    {
        var values = SnmpIdentity.Read(new Dictionary<string, string>
        {
            [SnmpObjects.SysDescr] = "Axis P3245-LVE\nFirmware 10.9\nSerial ABC",
        });

        var description = Assert.Single(values, v => v.Field == "description");
        Assert.Equal("Axis P3245-LVE", description.Value);
    }

    [Fact]
    public void A_device_that_answered_nothing_produces_no_values_rather_than_blanks()
    {
        Assert.Empty(SnmpIdentity.Read(new Dictionary<string, string>()));
        Assert.Empty(SnmpIdentity.Read(new Dictionary<string, string> { [SnmpObjects.SysName] = "   " }));
    }

    [Fact]
    public void The_objects_asked_for_are_reads_and_include_the_printer_status_pair()
    {
        Assert.Contains(SnmpObjects.PrinterStatus, SnmpObjects.ForADevice);
        Assert.Contains(SnmpObjects.PrinterErrorState, SnmpObjects.ForADevice);
        Assert.Contains(SnmpObjects.PrinterName, SnmpObjects.ForADevice);
    }
}
