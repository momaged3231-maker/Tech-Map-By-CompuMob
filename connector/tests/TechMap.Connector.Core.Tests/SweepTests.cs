using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The ping and ARP pass, and the candidates it builds.
///
/// Nothing here touches a network: the sweep takes its answers from a fake, and the ARP
/// parser is fed the text Windows actually prints, in more than one language, because the
/// column headings are translated and the entries are not.
/// </summary>
public sealed class SweepTests
{
    private static SubnetScope Scope() => SubnetScope.Parse(new[] { "10.0.0.0/24" });

    [Fact]
    public void AnEntryOutsideTheConsentedRangeIsNotACandidate()
    {
        var candidates = SweepCandidates.Build(
            Scope(),
            new[]
            {
                new ArpEntry("10.0.0.5", "aa:bb:cc:dd:ee:01"),
                new ArpEntry("192.168.1.5", "aa:bb:cc:dd:ee:02"),
                new ArpEntry("10.0.1.5", "aa:bb:cc:dd:ee:03"),
            },
            Array.Empty<string>());

        Assert.Single(candidates);
        Assert.Equal("10.0.0.5", candidates[0].Address);
    }

    [Fact]
    public void TheNetworkAndBroadcastAddressesAreNeverCandidates()
    {
        var candidates = SweepCandidates.Build(
            Scope(),
            new[]
            {
                new ArpEntry("10.0.0.0", "aa:bb:cc:dd:ee:01"),
                new ArpEntry("10.0.0.255", "ff:ff:ff:ff:ff:ff"),
            },
            new[] { "10.0.0.0", "10.0.0.255" });

        Assert.Empty(candidates);
    }

    [Fact]
    public void AnAddressThatAnsweredIcmpWithNoArpEntryIsStillACandidate()
    {
        var candidates = SweepCandidates.Build(Scope(), Array.Empty<ArpEntry>(), new[] { "10.0.0.9" });

        var candidate = Assert.Single(candidates);
        Assert.Equal("10.0.0.9", candidate.Address);
        Assert.Null(candidate.Mac);
        Assert.True(candidate.AnsweredIcmp);
    }

    [Fact]
    public void AnArpEntryThatNeverAnsweredIcmpIsACandidateToo()
    {
        // A device that blocks ICMP but is on the wire - a phone that has gone to sleep, a
        // printer with a firewall - is exactly what the ARP half of the sweep is for.
        var candidates = SweepCandidates.Build(
            Scope(),
            new[] { new ArpEntry("10.0.0.7", "aa:bb:cc:dd:ee:07") },
            Array.Empty<string>());

        var candidate = Assert.Single(candidates);
        Assert.Equal("aa:bb:cc:dd:ee:07", candidate.Mac);
        Assert.False(candidate.AnsweredIcmp);
    }

    [Fact]
    public void AnAddressFoundBothWaysIsOneCandidateCarryingBothFacts()
    {
        var candidates = SweepCandidates.Build(
            Scope(),
            new[] { new ArpEntry("10.0.0.8", "aa:bb:cc:dd:ee:08") },
            new[] { "10.0.0.8" });

        var candidate = Assert.Single(candidates);
        Assert.Equal("aa:bb:cc:dd:ee:08", candidate.Mac);
        Assert.True(candidate.AnsweredIcmp);
    }

    [Fact]
    public void CandidatesComeBackInAddressOrder()
    {
        var candidates = SweepCandidates.Build(
            Scope(),
            new[]
            {
                new ArpEntry("10.0.0.20", "aa:bb:cc:dd:ee:20"),
                new ArpEntry("10.0.0.3", "aa:bb:cc:dd:ee:03"),
            },
            new[] { "10.0.0.100" });

        Assert.Equal(new[] { "10.0.0.3", "10.0.0.20", "10.0.0.100" }, candidates.Select(c => c.Address));
    }

    [Fact]
    public void ASweepOnlyDeviceKeepsTheEvidenceThatFoundIt()
    {
        var arpOnly = DeviceIdentifier.FromSweep(new SweepCandidate("10.0.0.7", "aa:bb:cc:dd:ee:07", false));
        Assert.Equal("mac:aa:bb:cc:dd:ee:07", arpOnly.DeviceKey);
        Assert.Equal(IdentityConfidence.Mac, arpOnly.Confidence);
        Assert.Equal(DiscoveryMethod.Arp, arpOnly.Method);
        Assert.False(arpOnly.AnsweredIcmp);

        var icmpAndArp = DeviceIdentifier.FromSweep(new SweepCandidate("10.0.0.8", "aa:bb:cc:dd:ee:08", true));
        Assert.Equal(DiscoveryMethod.IcmpAndArp, icmpAndArp.Method);

        var addressOnly = DeviceIdentifier.FromSweep(new SweepCandidate("10.0.0.9", null, true));
        Assert.Equal("addr:10.0.0.9", addressOnly.DeviceKey);
        Assert.Equal(IdentityConfidence.AddressOnly, addressOnly.Confidence);
        Assert.Equal(DiscoveryMethod.Icmp, addressOnly.Method);
    }

    [Fact]
    public void AnArpTableInEnglishIsRead()
    {
        const string output = """
            Interface: 10.0.0.10 --- 0x9
              Internet Address      Physical Address      Type
              10.0.0.1              3c-7c-3f-11-22-33     dynamic
              10.0.0.9              00-1a-2b-3c-4d-5e     dynamic
              10.0.0.255            ff-ff-ff-ff-ff-ff     static
            """;

        var entries = ArpTableParser.Parse(output);

        Assert.Equal(3, entries.Count);
        Assert.Equal("10.0.0.1", entries[0].Address);
        Assert.Equal("3c:7c:3f:11:22:33", entries[0].Mac);
    }

    [Fact]
    public void AnArpTableInAnotherLanguageIsReadTheSameWay()
    {
        // Windows translates the headings ("Internetadresse", "Adresse Internet") and not the
        // entries, so the parser matches an address and a MAC, never a heading.
        const string output = """
            Schnittstelle: 10.0.0.10 --- 0x9
              Internetadresse       Physische Adresse     Typ
              10.0.0.1              3c-7c-3f-11-22-33     dynamisch
            Schnittstelle: 10.0.0.10 --- 0x9
              Adresse Internet      Adresse physique      Type
              10.0.0.2              00-11-22-33-44-55     dynamique
            """;

        var entries = ArpTableParser.Parse(output);

        Assert.Equal(2, entries.Count);
        Assert.Equal("3c:7c:3f:11:22:33", entries[0].Mac);
        Assert.Equal("00:11:22:33:44:55", entries[1].Mac);
    }

    [Fact]
    public void JunkLinesAreNotEntries()
    {
        const string output = """
            Interface: 10.0.0.10 --- 0x9
              Internet Address      Physical Address      Type
              no address here       aa-bb-cc-dd-ee-ff     dynamic
              10.0.0.1              (incomplete)          dynamic
            """;

        var entries = ArpTableParser.Parse(output);

        Assert.Single(entries);
        Assert.Equal("10.0.0.1", entries[0].Address);
        Assert.Null(entries[0].Mac);
    }

    [Fact]
    public async Task TheSweepProbesOnlyAddressesInsideTheConsent()
    {
        var sweeper = new FakeSweeper(
            answers: new[] { "10.0.0.4" },
            arp: new[] { new ArpEntry("10.0.0.4", "aa:bb:cc:dd:ee:04") });

        var sweep = new HostSweep(Scope(), sweeper, maxConcurrent: 4, maxPacketsPerSecond: 100);

        var result = await sweep.ExecuteAsync(
            new[] { "10.0.0.4", "10.0.0.5", "192.168.1.1", "10.0.0.0", "10.0.0.255" },
            CancellationToken.None);

        Assert.Equal(new[] { "10.0.0.4", "10.0.0.5" }, sweeper.Probed.OrderBy(a => a, StringComparer.Ordinal));
        Assert.Equal(2, result.Probed);
        // 10.0.0.5 was probed, did not answer and is in no ARP entry: not a device.
        Assert.Equal(new[] { "10.0.0.4" }, result.Candidates.Select(candidate => candidate.Address));
    }

    [Fact]
    public async Task AnAddressThatErrorsIsCountedAndDoesNotEndTheSweep()
    {
        var sweeper = new FakeSweeper(
            answers: new[] { "10.0.0.6" },
            arp: Array.Empty<ArpEntry>(),
            failOn: "10.0.0.5");

        var sweep = new HostSweep(Scope(), sweeper, maxConcurrent: 2, maxPacketsPerSecond: 100);

        var result = await sweep.ExecuteAsync(new[] { "10.0.0.5", "10.0.0.6" }, CancellationToken.None);

        Assert.Equal(1, result.Failures);
        Assert.Equal(new[] { "10.0.0.6" }, result.Candidates.Select(candidate => candidate.Address));
    }

    private sealed class FakeSweeper : IHostSweeper
    {
        private readonly HashSet<string> _answers;
        private readonly IReadOnlyList<ArpEntry> _arp;
        private readonly string? _failOn;
        private readonly List<string> _probed = new();

        public FakeSweeper(IEnumerable<string> answers, IReadOnlyList<ArpEntry> arp, string? failOn = null)
        {
            _answers = new HashSet<string>(answers, StringComparer.Ordinal);
            _arp = arp;
            _failOn = failOn;
        }

        public IReadOnlyList<string> Probed
        {
            get
            {
                lock (_probed)
                {
                    return _probed.ToList();
                }
            }
        }

        public Task<bool> PingAsync(string address, CancellationToken cancellationToken)
        {
            lock (_probed)
            {
                _probed.Add(address);
            }

            if (string.Equals(address, _failOn, StringComparison.Ordinal))
            {
                throw new InvalidOperationException("this address cannot be probed");
            }

            return Task.FromResult(_answers.Contains(address));
        }

        public Task<IReadOnlyList<ArpEntry>> ReadArpTableAsync(CancellationToken cancellationToken) =>
            Task.FromResult(_arp);
    }
}
