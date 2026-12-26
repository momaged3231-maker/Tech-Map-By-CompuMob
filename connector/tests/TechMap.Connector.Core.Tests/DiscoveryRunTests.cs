using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// A walker that answers from a script, so the run's rules are testable without a network
/// and without Windows. This is the fake the specification's "testable without Windows"
/// claim rests on.
/// </summary>
internal sealed class FakeWalker : ISnmpWalker
{
    private readonly Func<string, string, IReadOnlyList<SnmpObject>?> _answers;

    public FakeWalker(Func<string, string, IReadOnlyList<SnmpObject>?> answers)
    {
        _answers = answers;
    }

    public List<string> Probed { get; } = new();

    public Task<IReadOnlyList<SnmpObject>> GetAsync(string host, IReadOnlyList<string> oids, CancellationToken cancellationToken)
    {
        Probed.Add(host);
        var answer = _answers(host, "get");
        if (answer is null)
        {
            throw new SnmpTimeoutException("no answer");
        }

        return Task.FromResult(answer);
    }

    public Task<IReadOnlyList<SnmpObject>> WalkAsync(string host, string rootOid, CancellationToken cancellationToken)
    {
        var answer = _answers(host, rootOid);
        return Task.FromResult(answer ?? (IReadOnlyList<SnmpObject>)Array.Empty<SnmpObject>());
    }
}

internal sealed class FixedClock : IClock
{
    public DateTimeOffset UtcNow { get; set; } = new(2026, 12, 24, 20, 0, 0, TimeSpan.Zero);
}

public sealed class DiscoveryRunTests
{
    private static DiscoveryRun Run(ISnmpWalker walker, params string[] cidrs) =>
        new(SubnetScope.Parse(cidrs), walker, new FixedClock());

    [Fact]
    public async Task NeverTouchesAnAddressOutsideTheConsent()
    {
        var walker = new FakeWalker((_, _) => new[] { new SnmpObject("1.3.6.1.2.1.1.5.0", "sw-01") });
        var run = Run(walker, "10.20.30.0/24");

        var result = await run.ExecuteAsync(new[] { "10.20.30.2", "10.20.99.9" }, "run-1", CancellationToken.None);

        Assert.DoesNotContain("10.20.99.9", walker.Probed);
        Assert.Contains(result.Refusals, refusal => refusal.Address == "10.20.99.9");
        Assert.Single(result.Devices);
    }

    [Fact]
    public async Task CountsAnAddressThatDoesNotAnswerAsAFindingNotAnError()
    {
        var walker = new FakeWalker((host, _) => host.EndsWith(".2", StringComparison.Ordinal) ? null : new[] { new SnmpObject("1.3.6.1.2.1.1.5.0", "sw") });
        var run = Run(walker, "10.20.30.0/24");

        var result = await run.ExecuteAsync(new[] { "10.20.30.2", "10.20.30.3" }, "run-1", CancellationToken.None);

        Assert.Equal(2, result.HostsProbed);
        Assert.Equal(1, result.HostsResponding);
        Assert.Equal(0, result.Errors);
    }

    [Fact]
    public async Task ReportsACredentialFailureAsAFindingWithAReason()
    {
        var walker = new FakeWalker((_, _) => throw new SnmpAuthenticationException("wrong community"));
        var run = Run(walker, "10.20.30.0/24");

        var result = await run.ExecuteAsync(new[] { "10.20.30.2" }, "run-1", CancellationToken.None);

        Assert.Empty(result.Devices);
        Assert.Equal(1, result.Errors);
        Assert.Contains("credentials", result.Refusals[0].Reason, StringComparison.Ordinal);
    }

    [Fact]
    public async Task ReadsTheIdentityAndTheSerialWhenTheDeviceHasOne()
    {
        var walker = new FakeWalker((_, kind) => kind switch
        {
            "get" => new[]
            {
                new SnmpObject("1.3.6.1.2.1.1.5.0", "hq-core-sw-01"),
                new SnmpObject("1.3.6.1.2.1.1.2.0", "1.3.6.1.4.1.9.1.1208"),
                new SnmpObject("1.3.6.1.2.1.1.1.0", "Cisco IOS Software"),
            },
            "1.3.6.1.2.1.2.2.1.6" => new[] { new SnmpObject("1.3.6.1.2.1.2.2.1.6.10101", "00 1c 0e aa bb 01") },
            "1.3.6.1.2.1.31.1.1.1.1" => new[] { new SnmpObject("1.3.6.1.2.1.31.1.1.1.1.10101", "GigabitEthernet0/1") },
            "1.3.6.1.2.1.47.1.1.1.1.11" => new[] { new SnmpObject("1.3.6.1.2.1.47.1.1.1.1.11.1", "FOC1234X5YZ") },
            _ => null,
        });
        var run = Run(walker, "10.20.30.0/24");

        var result = await run.ExecuteAsync(new[] { "10.20.30.2" }, "run-1", CancellationToken.None);

        var device = Assert.Single(result.Devices);
        Assert.Equal("serial:FOC1234X5YZ", device.DeviceKey);
        Assert.Equal("Cisco", device.Vendor);
        Assert.Equal("GigabitEthernet0/1", device.Interfaces[0].Name);
    }

    [Fact]
    public async Task StopsAtTheRunLimitRatherThanSweepingEverything()
    {
        var walker = new FakeWalker((_, _) => new[] { new SnmpObject("1.3.6.1.2.1.1.5.0", "sw") });
        var run = Run(walker, "10.20.0.0/22");
        var targets = SubnetScope.Parse(new[] { "10.20.0.0/22" }).Hosts().Select(address => address.ToString()).ToList();

        var result = await run.ExecuteAsync(targets, "run-1", CancellationToken.None);

        Assert.True(result.HostsProbed <= DiscoveryRun.MaxDevicesPerRun);
    }

    [Fact]
    public async Task DoesNotSendLadderProbesToOutOfScopeAddresses()
    {
        var walker = new FakeWalker((_, _) => new[] { new SnmpObject("1.3.6.1.2.1.1.5.0", "sw") });
        var ports = new RecordingPortScanner();
        var http = new RecordingHttpReader();
        var ladder = new LadderProbes(new NoopMulticast(), http, ports, ceiling: TimeSpan.FromSeconds(5));
        var run = new DiscoveryRun(SubnetScope.Parse(new[] { "10.20.30.0/24" }), walker, new FixedClock(), ladder);

        await run.ExecuteAsync(new[] { "10.20.30.2", "10.20.99.9" }, "run-1", CancellationToken.None);

        Assert.Contains("10.20.30.2", ports.Addresses);
        Assert.DoesNotContain("10.20.99.9", ports.Addresses);
        Assert.DoesNotContain("10.20.99.9", http.Addresses);
    }
}

internal sealed class RecordingPortScanner : IPortScanner
{
    public List<string> Addresses { get; } = new();

    public Task<IReadOnlyList<int>> OpenAsync(string address, IReadOnlyList<int> ports, TimeSpan timeout, CancellationToken cancellationToken)
    {
        Addresses.Add(address);
        return Task.FromResult<IReadOnlyList<int>>(Array.Empty<int>());
    }
}

internal sealed class RecordingHttpReader : IHttpReader
{
    public List<string> Addresses { get; } = new();

    public Task<string?> GetAsync(string url, CancellationToken cancellationToken)
    {
        var host = new Uri(url).Host;
        Addresses.Add(host);
        return Task.FromResult<string?>(null);
    }
}

internal sealed class NoopMulticast : IMulticastExchange
{
    public Task<IReadOnlyList<MulticastAnswer>> ExchangeAsync(int port, byte[] request, TimeSpan window, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<MulticastAnswer>>(Array.Empty<MulticastAnswer>());
}
