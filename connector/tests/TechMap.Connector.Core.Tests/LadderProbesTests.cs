using System.Text;
using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class LadderProbesTests
{
    private sealed class FakeMulticast : IMulticastExchange
    {
        public Dictionary<int, List<MulticastAnswer>> Answers { get; } = new();

        public List<int> Asked { get; } = new();

        public Task<IReadOnlyList<MulticastAnswer>> ExchangeAsync(int port, byte[] request, TimeSpan window, CancellationToken cancellationToken)
        {
            Asked.Add(port);
            IReadOnlyList<MulticastAnswer> answers = Answers.TryGetValue(port, out var found)
                ? found
                : Array.Empty<MulticastAnswer>();
            return Task.FromResult(answers);
        }
    }

    private sealed class FakeHttp : IHttpReader
    {
        public Dictionary<string, string> Pages { get; } = new(StringComparer.OrdinalIgnoreCase);

        public List<string> Asked { get; } = new();

        public Task<string?> GetAsync(string url, CancellationToken cancellationToken)
        {
            Asked.Add(url);
            return Task.FromResult(Pages.TryGetValue(url, out var body) ? body : (string?)null);
        }
    }

    private sealed class FakePorts : IPortScanner
    {
        public Dictionary<string, IReadOnlyList<int>> Open { get; } = new(StringComparer.OrdinalIgnoreCase);

        public Task<IReadOnlyList<int>> OpenAsync(string address, IReadOnlyList<int> ports, TimeSpan timeout, CancellationToken cancellationToken)
        {
            IReadOnlyList<int> open = Open.TryGetValue(address, out var found) ? found : Array.Empty<int>();
            return Task.FromResult(open);
        }
    }

    private static MulticastAnswer Answer(string address, string payload) =>
        new(address, Encoding.UTF8.GetBytes(payload));

    private const string PrinterAnswer = "HTTP/1.1 200 OK\r\nLOCATION: http://10.0.0.31:80/description.xml\r\nSERVER: EPSON UPnP/1.0\r\nST: urn:schemas-upnp-org:device:Printer:1\r\n\r\n";

    private const string PrinterDescription = """
        <root xmlns="urn:schemas-upnp-org:device-1-0">
          <device>
            <deviceType>urn:schemas-upnp-org:device:Printer:1</deviceType>
            <friendlyName>FRONT DESK RECEIPT</friendlyName>
            <manufacturer>Seiko Epson Corporation</manufacturer>
            <modelName>EPSON TM-T88VI</modelName>
          </device>
        </root>
        """;

    private static (LadderProbes Probes, FakeMulticast Multicast, FakeHttp Http, FakePorts Ports) Build()
    {
        var multicast = new FakeMulticast();
        var http = new FakeHttp();
        var ports = new FakePorts();
        return (new LadderProbes(multicast, http, ports), multicast, http, ports);
    }

    [Fact]
    public async Task A_ladder_with_no_time_left_asks_nothing_and_says_so()
    {
        var multicast = new FakeMulticast();
        var http = new FakeHttp();
        var ports = new FakePorts();
        var probes = new LadderProbes(multicast, http, ports, TimeSpan.Zero);

        var answers = await probes.CollectAsync(new[] { "10.0.0.1", "10.0.0.2" }, CancellationToken.None);

        Assert.True(answers.CeilingReached);
        Assert.Equal(2, answers.AddressesNotAsked);
        Assert.Empty(answers.OpenPorts);
        Assert.Empty(answers.Titles);
    }

    [Fact]
    public async Task A_ladder_with_time_left_does_not_claim_a_ceiling()
    {
        var (probes, _, _, _) = Build();

        var answers = await probes.CollectAsync(new[] { "10.0.0.1" }, CancellationToken.None);

        Assert.False(answers.CeilingReached);
        Assert.Equal(0, answers.AddressesNotAsked);
    }

    [Fact]
    public async Task The_three_multicast_probes_are_asked_on_their_own_ports()
    {
        var (probes, multicast, _, _) = Build();

        await probes.CollectAsync(Array.Empty<string>(), CancellationToken.None);

        Assert.Equal(new[] { 3702, 1900, 5353 }, multicast.Asked);
    }

    [Fact]
    public async Task An_ssdp_answer_is_named_from_the_description_it_pointed_at()
    {
        var (probes, multicast, http, _) = Build();
        multicast.Answers[1900] = new List<MulticastAnswer> { Answer("10.0.0.31", PrinterAnswer) };
        http.Pages["http://10.0.0.31:80/description.xml"] = PrinterDescription;

        var answers = await probes.CollectAsync(new[] { "10.0.0.31" }, CancellationToken.None);

        var answer = Assert.Single(answers.Ssdp);
        Assert.Equal("10.0.0.31", answer.Address);
        Assert.Equal("FRONT DESK RECEIPT", answer.Response.Description?.FriendlyName);
        Assert.Equal("EPSON TM-T88VI", answer.Response.Description?.ModelName);
    }

    [Fact]
    public async Task One_description_is_read_once_even_when_a_device_answers_several_times()
    {
        var (probes, multicast, http, _) = Build();
        multicast.Answers[1900] = new List<MulticastAnswer>
        {
            Answer("10.0.0.31", PrinterAnswer),
            Answer("10.0.0.31", PrinterAnswer.Replace("Printer:1", "Basic:1", StringComparison.Ordinal)),
        };
        http.Pages["http://10.0.0.31:80/description.xml"] = PrinterDescription;

        var answers = await probes.CollectAsync(Array.Empty<string>(), CancellationToken.None);

        Assert.Single(answers.Ssdp);
        Assert.Single(http.Asked);
    }

    [Fact]
    public async Task A_notification_is_not_treated_as_an_answer()
    {
        var (probes, multicast, _, _) = Build();
        multicast.Answers[1900] = new List<MulticastAnswer>
        {
            Answer("10.0.0.44", "NOTIFY * HTTP/1.1\r\nNT: upnp:rootdevice\r\nLOCATION: http://10.0.0.44/d.xml\r\n\r\n"),
        };

        var answers = await probes.CollectAsync(Array.Empty<string>(), CancellationToken.None);

        Assert.Empty(answers.Ssdp);
    }

    [Fact]
    public async Task A_device_that_already_gave_its_name_is_not_asked_for_a_page_title()
    {
        var (probes, multicast, http, _) = Build();
        multicast.Answers[1900] = new List<MulticastAnswer> { Answer("10.0.0.31", PrinterAnswer) };
        http.Pages["http://10.0.0.31:80/description.xml"] = PrinterDescription;

        var answers = await probes.CollectAsync(new[] { "10.0.0.31" }, CancellationToken.None);

        Assert.DoesNotContain("http://10.0.0.31/", http.Asked);
        Assert.Empty(answers.Titles);
    }

    [Fact]
    public async Task A_device_with_no_name_gets_its_page_title_tried_and_kept_when_it_has_one()
    {
        var (probes, multicast, http, _) = Build();
        multicast.Answers[1900] = new List<MulticastAnswer>
        {
            Answer("10.0.0.50", "HTTP/1.1 200 OK\r\nST: upnp:rootdevice\r\n\r\n"),
        };
        http.Pages["http://10.0.0.50/"] = "<html><head><title>HIKVISION DS-2CD2143G0-I</title></head></html>";

        var answers = await probes.CollectAsync(new[] { "10.0.0.50" }, CancellationToken.None);

        Assert.Equal("HIKVISION DS-2CD2143G0-I", answers.Titles["10.0.0.50"]);
    }

    [Fact]
    public async Task An_address_with_no_open_port_is_not_recorded_as_having_none()
    {
        var (probes, _, _, ports) = Build();
        ports.Open["10.0.0.31"] = new[] { 9100 };

        var answers = await probes.CollectAsync(new[] { "10.0.0.31", "10.0.0.32" }, CancellationToken.None);

        Assert.True(answers.OpenPorts.ContainsKey("10.0.0.31"));
        Assert.False(answers.OpenPorts.ContainsKey("10.0.0.32"));
    }

    [Fact]
    public async Task A_ws_discovery_answer_becomes_a_device()
    {
        var (probes, multicast, _, _) = Build();
        multicast.Answers[3702] = new List<MulticastAnswer>
        {
            Answer("10.0.0.31", """
                <soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"
                               xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing"
                               xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery">
                  <soap:Body><wsd:ProbeMatches><wsd:ProbeMatch>
                    <wsa:EndpointReference><wsa:Address>urn:uuid:33333333-2222-3333-4444-555555555555</wsa:Address></wsa:EndpointReference>
                    <wsd:Types>wprt:PrintDeviceType</wsd:Types>
                  </wsd:ProbeMatch></wsd:ProbeMatches></soap:Body>
                </soap:Envelope>
                """),
        };

        var answers = await probes.CollectAsync(Array.Empty<string>(), CancellationToken.None);

        var device = Assert.Single(answers.WsDiscovery);
        Assert.Equal(WsDiscoveryClass.Printer, device.DeviceClass);
    }
}
