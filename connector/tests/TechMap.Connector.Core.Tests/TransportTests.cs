using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class TransportTests
{
    [Fact]
    public async Task A_port_check_against_a_name_that_does_not_resolve_is_not_open_and_does_not_throw()
    {
        var scanner = new TcpPortScanner();

        var open = await scanner.OpenAsync(
            "this-name-does-not-exist.invalid",
            new[] { 9100 },
            TimeSpan.FromMilliseconds(200),
            CancellationToken.None);

        Assert.Empty(open);
    }

    [Fact]
    public async Task A_port_check_on_an_unroutable_address_ends_at_its_timeout()
    {
        var scanner = new TcpPortScanner();

        var open = await scanner.OpenAsync(
            "192.0.2.1",
            new[] { 631, 9100 },
            TimeSpan.FromMilliseconds(150),
            CancellationToken.None);

        Assert.Empty(open);
    }

    [Fact]
    public async Task The_page_reader_refuses_anything_that_is_not_http()
    {
        var reader = new HttpReader();

        Assert.Null(await reader.GetAsync("file:///etc/passwd", CancellationToken.None));
        Assert.Null(await reader.GetAsync("not a url", CancellationToken.None));
        Assert.Null(await reader.GetAsync("ftp://10.0.0.31/firmware.bin", CancellationToken.None));
    }

    [Fact]
    public async Task A_multicast_exchange_returns_promptly_when_nothing_answers()
    {
        var exchange = new UdpMulticastExchange();
        var started = DateTime.UtcNow;

        var answers = await exchange.ExchangeAsync(
            1900,
            System.Text.Encoding.UTF8.GetBytes("M-SEARCH * HTTP/1.1\r\n\r\n"),
            TimeSpan.FromMilliseconds(250),
            CancellationToken.None);

        Assert.Empty(answers);
        Assert.True(DateTime.UtcNow - started < TimeSpan.FromSeconds(10), "the window should bound the wait");
    }
}
