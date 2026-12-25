using System.Text;
using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class NameResolversTests
{
    private static byte[] NbtstatAnswer(string name, byte suffix = 0x00)
    {
        var packet = new List<byte>(new byte[56]);
        packet.Add(0x01); // one name
        var entry = new byte[18];
        var padded = name.PadRight(15).Substring(0, 15);
        Array.Copy(Encoding.ASCII.GetBytes(padded), entry, 15);
        entry[15] = suffix;
        packet.AddRange(entry);
        return packet.ToArray();
    }

    [Fact]
    public void A_machine_name_in_an_nbstat_answer_is_read()
    {
        Assert.Equal("TILL-PC", NetBiosQuery.ParseName(NbtstatAnswer("TILL-PC")));
    }

    [Fact]
    public void A_service_or_group_entry_is_not_the_machine_name()
    {
        // 0x1C is the domain group, 0x1B the domain master browser: neither names this machine.
        Assert.Null(NetBiosQuery.ParseName(NbtstatAnswer("WORKGROUP", 0x1C)));
        Assert.Null(NetBiosQuery.ParseName(NbtstatAnswer("WORKGROUP", 0x1B)));
    }

    [Fact]
    public void The_server_service_suffix_still_names_the_machine()
    {
        Assert.Equal("RECORDER", NetBiosQuery.ParseName(NbtstatAnswer("RECORDER", 0x20)));
    }

    [Fact]
    public void A_packet_that_is_not_an_answer_names_nothing()
    {
        Assert.Null(NetBiosQuery.ParseName(Array.Empty<byte>()));
        Assert.Null(NetBiosQuery.ParseName(Encoding.ASCII.GetBytes("hello")));
        Assert.Null(NetBiosQuery.ParseName(NbtstatAnswer("   ")));
    }

    [Fact]
    public void The_query_is_a_wildcard_nbstat_question()
    {
        var query = NetBiosQuery.BuildQuery();

        Assert.Equal(0x82, query[0]);
        Assert.Equal(1, query[5]);
        Assert.Equal(0x21, query[^3]);
        Assert.Equal(0x20, query[12]);
    }

    [Fact]
    public async Task A_name_that_does_not_resolve_is_no_name_and_not_an_exception()
    {
        var resolvers = new NameResolvers();

        Assert.Null(await resolvers.ReverseDnsAsync("this-name-does-not-exist.invalid", CancellationToken.None));
        Assert.Null(await resolvers.NetBiosAsync("not an address", CancellationToken.None));
    }

    [Fact]
    public void A_resolved_name_carries_the_resolver_that_found_it()
    {
        var value = NameResolvers.Value("TILL-PC", DiscoveryMethod.NetBios);

        Assert.NotNull(value);
        Assert.Equal("name", value!.Field);
        Assert.Equal(EvidenceSource.Observed, value.Source);
        Assert.Contains("NetBIOS", value.Describe());
        Assert.Null(NameResolvers.Value("   ", DiscoveryMethod.NetBios));
    }
}
