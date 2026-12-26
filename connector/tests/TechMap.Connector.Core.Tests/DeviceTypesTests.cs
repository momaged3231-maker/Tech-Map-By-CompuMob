using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class DeviceTypesTests
{
    private static DiscoveredDevice Device(
        string? sysName = null,
        string? sysDescr = null,
        string? vendor = null,
        IReadOnlyList<ObservedValue>? values = null) => new()
    {
        DeviceKey = "addr:10.0.0.1",
        Confidence = IdentityConfidence.AddressOnly,
        Address = "10.0.0.1",
        SysName = sysName,
        SysDescr = sysDescr,
        Vendor = vendor,
        Values = values ?? Array.Empty<ObservedValue>(),
    };

    [Fact]
    public void ASysDescrThatNamesACameraGivesACameraTypeAndSaysWhereItCameFrom()
    {
        var enriched = DeviceTypes.Enrich(Device(sysDescr: "Hikvision Network Camera DS-2CD2xxx"));

        var type = Assert.Single(enriched.Values, v => v.Field == "type");
        Assert.Equal("Camera", type.Value);
        Assert.Equal(EvidenceSource.Inferred, type.Source);
        Assert.Equal(DiscoveryMethod.Snmp, type.Method);
        Assert.Contains("sysDescr", type.Detail);
    }

    [Fact]
    public void AnOpenPrinterPortMakesItLookLikeAPrinter()
    {
        var open = new ObservedValue
        {
            Field = "open port", Value = "9100", Source = EvidenceSource.Observed,
            Method = DiscoveryMethod.PortProbe, Detail = null,
        };

        var enriched = DeviceTypes.Enrich(Device(values: new[] { open }));

        var type = Assert.Single(enriched.Values, v => v.Field == "type");
        Assert.Equal("Printer", type.Value);
        Assert.Equal(EvidenceSource.Inferred, type.Source);
        Assert.Contains("TCP 9100", type.Detail);
    }

    [Fact]
    public void AObservedTypeFromADeviceIsNeverReplaced()
    {
        var observed = new ObservedValue
        {
            Field = "type", Value = "Camera", Source = EvidenceSource.Observed,
            Method = DiscoveryMethod.WsDiscovery, Detail = "the types it claimed",
        };

        var enriched = DeviceTypes.Enrich(Device(sysDescr: "Kyocera Printer", values: new[] { observed }));

        Assert.Single(enriched.Values, v => v.Field == "type");
        Assert.Equal("Camera", enriched.Values[0].Value);
    }

    [Fact]
    public void AHuaweiVendorAloneIsCalledARouterNotAGuessedModel()
    {
        var enriched = DeviceTypes.Enrich(Device(vendor: "HUAWEI TECHNOLOGIES CO.,LTD"));

        var type = Assert.Single(enriched.Values, v => v.Field == "type");
        Assert.Equal("Router", type.Value);
        Assert.Equal(EvidenceSource.Inferred, type.Source);
    }

    [Fact]
    public void ADeviceWithNoEvidenceIsLeftUntyped()
    {
        Assert.Empty(DeviceTypes.Enrich(Device(sysName: "UNKNOWN-DEVICE")).Values);
    }
}
