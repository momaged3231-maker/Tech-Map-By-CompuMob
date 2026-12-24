using TechMap.Connector.Core.Matching;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class CandidateMatcherTests
{
    private static DiscoveredDevice Device(
        string? serial = null,
        string? sysName = null,
        string? model = null,
        params string[] macs) => new()
    {
        DeviceKey = serial is not null ? $"serial:{serial}" : "addr:10.20.30.2",
        Confidence = serial is not null ? IdentityConfidence.Serial : IdentityConfidence.Fingerprint,
        Address = "10.20.30.2",
        SysName = sysName,
        ChassisSerial = serial,
        Model = model,
        Interfaces = macs
            .Select((mac, index) => new ObservedInterface { Index = index + 1, Name = $"Gi0/{index + 1}", Mac = mac })
            .ToList(),
    };

    private static DocumentedAsset Asset(
        string id,
        string? name = null,
        string? serial = null,
        string? model = null,
        params string[] macs) => new()
    {
        AssetId = id,
        Name = name,
        SerialNumber = serial,
        Model = model,
        InterfaceMacs = macs,
    };

    [Fact]
    public void MatchesOnSerialBeforeAnythingElse()
    {
        var result = CandidateMatcher.Match(
            Device(serial: "FOC1234", sysName: "something-else", macs: "00:1c:0e:aa:bb:01"),
            new[]
            {
                Asset("by-mac", name: "other", macs: "00:1c:0e:aa:bb:01"),
                Asset("by-serial", name: "hq-sw-01", serial: "foc1234"),
            });

        Assert.Equal("by-serial", result.AssetId);
        Assert.Equal(MatchStrength.Serial, result.Strength);
    }

    [Fact]
    public void ReportsWhatDiffersInsteadOfChangingTheAsset()
    {
        var result = CandidateMatcher.Match(
            Device(serial: "FOC1234", sysName: "hq-sw-01", model: "WS-C2960S-48TS-L"),
            new[] { Asset("a1", name: "HQ switch", serial: "FOC1234", model: "C2960") });

        Assert.Equal(CandidateState.Conflicting, result.State);
        Assert.Contains(result.Diff, change => change.Field == "name" && change.Documented == "HQ switch");
        Assert.Contains(result.Diff, change => change.Field == "model" && change.Observed == "WS-C2960S-48TS-L");
    }

    [Fact]
    public void CallsItMatchedWhenNothingDisagrees()
    {
        var result = CandidateMatcher.Match(
            Device(serial: "FOC1234", sysName: "hq-sw-01", model: "C2960"),
            new[] { Asset("a1", name: "hq-sw-01", serial: "FOC1234", model: "C2960") });

        Assert.Equal(CandidateState.Matched, result.State);
        Assert.Empty(result.Diff);
    }

    [Fact]
    public void TreatsASharedNameAsASuggestionNotAnIdentity()
    {
        var result = CandidateMatcher.Match(
            Device(sysName: "sw-01"),
            new[] { Asset("a1", name: "sw-01") });

        Assert.Equal(CandidateState.New, result.State);
        Assert.Equal(MatchStrength.Name, result.Strength);
        Assert.Null(result.AssetId);
    }

    [Fact]
    public void ProposesInterfacesTheAssetDoesNotHave()
    {
        var result = CandidateMatcher.Match(
            Device(serial: "FOC1234", macs: new[] { "00:1c:0e:aa:bb:01", "00:1c:0e:aa:bb:02" }),
            new[] { Asset("a1", serial: "FOC1234", macs: "00:1c:0e:aa:bb:01") });

        var interfaces = Assert.Single(result.Diff, change => change.Field == "interfaces");
        Assert.Equal("Gi0/2", interfaces.Observed);
    }

    [Fact]
    public void FindsNothingWhenNothingAgrees()
    {
        var result = CandidateMatcher.Match(Device(serial: "FOC9999"), new[] { Asset("a1", serial: "FOC1234") });

        Assert.Equal(CandidateState.New, result.State);
        Assert.Equal(MatchStrength.None, result.Strength);
    }
}
