using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class DeviceIdentityTests
{
    [Theory]
    [InlineData("00:1C:0E:AA:BB:CC", "00:1c:0e:aa:bb:cc")]
    [InlineData("001c.0eaa.bbcc", "00:1c:0e:aa:bb:cc")]
    [InlineData("00-1C-0E-AA-BB-CC", "00:1c:0e:aa:bb:cc")]
    public void NormalisesAMacHoweverTheDeviceWroteIt(string raw, string expected)
    {
        Assert.Equal(expected, DeviceIdentifier.NormaliseMac(raw));
    }

    [Theory]
    [InlineData("000000000000")]
    [InlineData("ff:ff:ff:ff:ff:ff")]
    [InlineData("02:00:4c:4f:4f:50")] // locally administered: a virtual adapter, not an identity
    [InlineData("")]
    [InlineData("not-a-mac")]
    public void RejectsMacsThatAreNotADeviceIdentity(string raw)
    {
        Assert.Null(DeviceIdentifier.NormaliseMac(raw));
    }

    [Theory]
    [InlineData("N/A")]
    [InlineData(" none ")]
    [InlineData("0")]
    public void DropsThePlaceholdersDevicesUseForAMissingSerial(string raw)
    {
        Assert.Null(DeviceIdentifier.Normalise(raw));
    }

    [Fact]
    public void PrefersTheSerialOverTheMacOverTheAddress()
    {
        var interfaces = new[] { new ObservedInterface { Index = 1, Name = "Gi0/1", Mac = "00:1c:0e:aa:bb:01" } };
        var scalars = new Dictionary<string, string> { ["1.3.6.1.2.1.1.5.0"] = "hq-sw-01" };

        var withSerial = DeviceIdentifier.Identify("10.20.30.2", scalars, interfaces, Array.Empty<ObservedNeighbour>(), "FOC1234");
        Assert.Equal("serial:FOC1234", withSerial.DeviceKey);
        Assert.Equal(IdentityConfidence.Serial, withSerial.Confidence);

        var withMac = DeviceIdentifier.Identify("10.20.30.2", scalars, interfaces, Array.Empty<ObservedNeighbour>(), null);
        Assert.Equal("mac:00:1c:0e:aa:bb:01", withMac.DeviceKey);
        Assert.Equal(IdentityConfidence.Mac, withMac.Confidence);

        var bare = DeviceIdentifier.Identify("10.20.30.2", new Dictionary<string, string>(), Array.Empty<ObservedInterface>(), Array.Empty<ObservedNeighbour>(), null);
        Assert.Equal("addr:10.20.30.2", bare.DeviceKey);
        Assert.Equal(IdentityConfidence.AddressOnly, bare.Confidence);
    }

    [Theory]
    [InlineData("1.3.6.1.4.1.9.1.1208", "Cisco")]
    [InlineData("1.3.6.1.4.1.41112.1.4", "Ubiquiti")]
    [InlineData("1.3.6.1.4.1.39165.1.2", "Hikvision")]
    [InlineData("1.3.6.1.4.1.37496.1", "Dahua")]
    [InlineData("1.3.6.1.4.1.11863.1", "TP-Link")]
    [InlineData("1.3.6.1.4.1.1347.2", "Kyocera")]
    [InlineData("1.3.6.1.4.1.1248.1", "Seiko Epson")]
    [InlineData("1.3.6.1.4.1.6889.1", "Avaya")]
    [InlineData("1.3.6.1.4.1.99999.1", null)]
    public void NamesTheVendorOnlyWhenTheEnterpriseNumberIsKnown(string oid, string? expected)
    {
        Assert.Equal(expected, DeviceIdentifier.VendorFrom(oid));
    }
}
