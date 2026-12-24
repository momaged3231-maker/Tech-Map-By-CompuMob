using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class SubnetScopeTests
{
    [Fact]
    public void AllowsOnlyAddressesInsideTheConsentedRange()
    {
        var scope = SubnetScope.Parse(new[] { "10.20.30.0/24" });

        Assert.True(scope.Allows("10.20.30.57"));
        Assert.False(scope.Allows("10.20.31.57"));
        Assert.False(scope.Allows("8.8.8.8"));
    }

    [Fact]
    public void HandlesAPrefixThatIsNotOnAByteBoundary()
    {
        var scope = SubnetScope.Parse(new[] { "10.20.16.0/22" });

        Assert.True(scope.Allows("10.20.16.1"));
        Assert.True(scope.Allows("10.20.19.254"));
        Assert.False(scope.Allows("10.20.20.1"));
    }

    [Fact]
    public void RefusesARangeLargerThanTheConsentMayCover()
    {
        var error = Assert.Throws<ArgumentOutOfRangeException>(() => SubnetScope.Parse(new[] { "10.0.0.0/8" }));
        Assert.Contains("/22", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void RefusesSomethingThatIsNotACidr()
    {
        Assert.Throws<FormatException>(() => SubnetScope.Parse(new[] { "10.20.30.0" }));
        Assert.Throws<FormatException>(() => SubnetScope.Parse(new[] { "10.20.30.0/33" }));
    }

    [Fact]
    public void RequiresAtLeastOneRange()
    {
        Assert.Throws<ArgumentException>(() => SubnetScope.Parse(Array.Empty<string>()));
    }

    [Fact]
    public void EnumeratesUsableHostsOnly()
    {
        var hosts = SubnetScope.Parse(new[] { "10.20.30.0/30" }).Hosts().Select(address => address.ToString()).ToList();

        Assert.Equal(new[] { "10.20.30.1", "10.20.30.2" }, hosts);
    }
}
