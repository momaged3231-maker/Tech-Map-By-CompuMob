using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class LadderAttachTests
{
    private static ObservedValue Value(string field, string value, DiscoveryMethod method, EvidenceSource source = EvidenceSource.Observed) => new()
    {
        Field = field,
        Value = value,
        Source = source,
        Method = method,
        Detail = null,
    };

    private static DiscoveredDevice Device(string address, string? sysName = null) => new()
    {
        DeviceKey = $"mac:001122334455",
        Confidence = IdentityConfidence.Mac,
        Address = address,
        SysName = sysName,
        Mac = "00:11:22:33:44:55",
    };

    [Fact]
    public void A_device_the_sweep_could_not_see_is_still_a_device()
    {
        var found = new[]
        {
            new LadderDevice
            {
                Address = "10.0.0.55",
                Values = new[] { Value("looks like a printer", "likely", DiscoveryMethod.PortProbe, EvidenceSource.Inferred) },
            },
        };

        var result = LadderAttach.Apply(Array.Empty<DiscoveredDevice>(), found);

        var device = Assert.Single(result);
        Assert.Equal("addr:10.0.0.55", device.DeviceKey);
        Assert.Equal(IdentityConfidence.AddressOnly, device.Confidence);
        Assert.Equal(DiscoveryMethod.PortProbe, device.Method);
        Assert.Single(device.Values);
    }

    [Fact]
    public void A_device_the_sweep_found_keeps_its_identity_and_gains_the_values()
    {
        var devices = new[] { Device("10.0.0.31", "EPSON1234") };
        var found = new[]
        {
            new LadderDevice
            {
                Address = "10.0.0.31",
                Name = "FRONT DESK RECEIPT",
                Values = new[] { Value("name", "FRONT DESK RECEIPT", DiscoveryMethod.Mdns) },
            },
        };

        var result = LadderAttach.Apply(devices, found);

        var device = Assert.Single(result);
        Assert.Equal("mac:001122334455", device.DeviceKey);
        Assert.Equal("EPSON1234", device.SysName);
        Assert.Equal("00:11:22:33:44:55", device.Mac);
        Assert.Single(device.Values);
    }

    [Fact]
    public void A_device_keeps_its_existing_values_beside_the_ladder_values()
    {
        var snmp = Value("sysName", "SWITCH-01", DiscoveryMethod.Snmp);
        var devices = new[] { Device("10.0.0.31", "SWITCH-01") with { Values = new[] { snmp } } };
        var found = new[]
        {
            new LadderDevice
            {
                Address = "10.0.0.31",
                Values = new[] { Value("name", "FRONT DESK", DiscoveryMethod.HttpTitle) },
            },
        };

        var device = Assert.Single(LadderAttach.Apply(devices, found));

        Assert.Contains(device.Values, v => v.Field == "sysName" && v.Method == DiscoveryMethod.Snmp);
        Assert.Contains(device.Values, v => v.Field == "name" && v.Method == DiscoveryMethod.HttpTitle);
    }

    [Fact]
    public void A_device_with_nothing_from_the_ladder_is_untouched()
    {
        var devices = new[] { Device("10.0.0.9", "SWITCH") };

        var result = LadderAttach.Apply(devices, Array.Empty<LadderDevice>());

        var device = Assert.Single(result);
        Assert.Empty(device.Values);
        Assert.Equal("SWITCH", device.SysName);
    }

    [Fact]
    public void The_same_address_is_never_added_twice()
    {
        var devices = new[] { Device("10.0.0.31") };
        var found = new[]
        {
            new LadderDevice { Address = "10.0.0.31", Values = new[] { Value("name", "A", DiscoveryMethod.Ssdp) } },
            new LadderDevice { Address = "10.0.0.31", Values = new[] { Value("name", "B", DiscoveryMethod.Mdns) } },
        };

        var result = LadderAttach.Apply(devices, found);

        Assert.Single(result);
    }
}
