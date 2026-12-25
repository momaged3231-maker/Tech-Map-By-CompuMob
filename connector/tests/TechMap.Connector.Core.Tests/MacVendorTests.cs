using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class MacVendorTests
{
    [Fact]
    public void The_table_is_the_registry_and_not_a_hand_written_list()
    {
        // The IEEE registry has tens of thousands of prefixes. A short table here would mean
        // somebody wrote it by hand, which is the thing this type exists to avoid.
        Assert.True(MacVendor.KnownPrefixes > 30000, $"only {MacVendor.KnownPrefixes} prefixes loaded");
    }

    [Fact]
    public void A_prefix_in_the_registry_gives_the_organisation_that_registered_it()
    {
        Assert.Equal("Seiko Epson Corporation", MacVendor.Lookup("00:00:48:12:34:56"));
        Assert.Equal("Nokia Shanghai Bell Co., Ltd.", MacVendor.Lookup("28-6F-B9-00-00-01"));
    }

    [Fact]
    public void The_address_is_read_the_same_whatever_separators_it_arrives_with()
    {
        Assert.Equal(MacVendor.Lookup("00:00:48:AA:BB:CC"), MacVendor.Lookup("000048aabbcc"));
        Assert.Equal(MacVendor.Lookup("00:00:48:AA:BB:CC"), MacVendor.Lookup("00-00-48-AA-BB-CC"));
    }

    [Fact]
    public void A_prefix_the_registry_does_not_know_names_nothing()
    {
        Assert.Null(MacVendor.Lookup("FF:FF:FF:00:00:00"));
        Assert.Null(MacVendor.Lookup("not a mac"));
        Assert.Null(MacVendor.Lookup(null));
        Assert.Null(MacVendor.Value("FF:FF:FF:00:00:00"));
    }

    [Fact]
    public void A_vendor_is_an_inference_and_says_which_registry_it_came_from()
    {
        var value = MacVendor.Value("00:00:48:12:34:56");

        Assert.NotNull(value);
        Assert.Equal(EvidenceSource.Inferred, value!.Source);
        Assert.Equal(DiscoveryMethod.MacOui, value.Method);
        Assert.Equal("vendor", value.Field);
        Assert.Contains("IEEE OUI registry", value.Detail);
        Assert.Contains("inferred", value.Describe());
    }
}
