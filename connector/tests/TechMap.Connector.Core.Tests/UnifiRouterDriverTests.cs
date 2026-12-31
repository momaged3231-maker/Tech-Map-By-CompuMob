using System.Net;
using System.Text;
using TechMap.Connector.Core.RouterManagement;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The UniFi driver, tested against a stand-in controller.
///
/// What this proves: the paths and bodies it sends, that the API key travels in its own header
/// and not in the URL, and that it refuses before sending anything when the controller has no
/// stored credential. What it does not prove: that a real controller accepts them - there is
/// none here, and the first run against a client's controller is what confirms it.
/// </summary>
public sealed class UnifiRouterDriverTests
{
    [Fact]
    public async Task Rename_writes_the_name_onto_the_client_with_that_mac()
    {
        var handler = new RecordingHandler(request =>
        {
            var path = request.RequestUri!.AbsolutePath;
            return path.EndsWith("/rest/user", StringComparison.Ordinal)
                ? Body("{\"data\":[{\"_id\":\"c1\",\"mac\":\"aa:bb:cc:dd:ee:01\"}]}")
                : Body("{\"data\":[]}");
        });

        var result = await Run(handler, RouterCommandAction.DeviceRename, new Dictionary<string, object?>
        {
            ["mac"] = "AA-BB-CC-DD-EE-01",
            ["name"] = "Cashier PC",
        });

        Assert.Equal(RouterCommandStatus.Succeeded, result.Status);
        Assert.Equal(
            new[]
            {
                "GET /proxy/network/api/s/default/rest/user",
                "PATCH /proxy/network/api/s/default/rest/user/c1",
            },
            handler.Seen.ToArray());
        Assert.Equal("{\"name\":\"Cashier PC\"}", handler.Bodies[1]);
    }

    [Fact]
    public async Task Wifi_set_writes_the_name_and_the_passphrase()
    {
        var handler = new RecordingHandler(request =>
            request.RequestUri!.AbsolutePath.EndsWith("/rest/wlanconf", StringComparison.Ordinal)
                ? Body("{\"data\":[{\"_id\":\"w1\",\"name\":\"CompuMob\"}]}")
                : Body("{\"data\":[]}"));

        var result = await Run(handler, RouterCommandAction.WifiSet, new Dictionary<string, object?>
        {
            ["ssid"] = "CompuMob Guest",
            ["password"] = "new-wifi-secret",
        });

        Assert.Equal(RouterCommandStatus.Succeeded, result.Status);
        Assert.Equal(
            new[]
            {
                "GET /proxy/network/api/s/default/rest/wlanconf",
                "PATCH /proxy/network/api/s/default/rest/wlanconf/w1",
            },
            handler.Seen.ToArray());
        Assert.Equal("{\"name\":\"CompuMob Guest\",\"x_passphrase\":\"new-wifi-secret\"}", handler.Bodies[1]);
    }

    [Fact]
    public async Task The_api_key_goes_in_its_own_header_and_never_in_the_url()
    {
        var handler = new RecordingHandler(_ => Body("{\"data\":[]}"));

        await Run(handler, RouterCommandAction.WifiGet, new Dictionary<string, object?>());

        Assert.All(handler.Seen, path => Assert.DoesNotContain("key", path, StringComparison.OrdinalIgnoreCase));
        Assert.All(handler.ApiKeys, key => Assert.Equal("controller-key", key));
    }

    [Fact]
    public async Task Nothing_is_sent_without_a_stored_credential()
    {
        var handler = new RecordingHandler(_ => Body("{\"data\":[]}"));

        var result = await Run(handler, RouterCommandAction.DeviceRename,
            new Dictionary<string, object?> { ["mac"] = "AA:BB:CC:DD:EE:01", ["name"] = "x" },
            withCredentials: false);

        Assert.Equal(RouterCommandStatus.Failed, result.Status);
        Assert.Contains("no stored API key or login", result.Error);
        Assert.Empty(handler.Seen);
    }

    private static async Task<RouterCommandResult> Run(
        RecordingHandler handler,
        RouterCommandAction action,
        Dictionary<string, object?> payload,
        bool withCredentials = true)
    {
        var target = new RouterTarget(
            "unifi-1",
            "192.168.1.1",
            null,
            "Ubiquiti",
            "UDM",
            "https://192.168.1.1",
            "unifi",
            null,
            null,
            withCredentials ? "controller-key" : null);

        var session = new RouterSession(target, new HttpClient(handler));
        var command = new RouterCommand(action, target.DeviceKey, "idem-unifi", payload, DateTimeOffset.UtcNow);
        return await new UnifiRouterDriver().ExecuteAsync(command, session);
    }

    private static HttpResponseMessage Body(string json) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(json, Encoding.UTF8, "application/json"),
    };

    private sealed class RecordingHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _respond;

        public RecordingHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) => _respond = respond;

        public List<string> Seen { get; } = new();
        public List<string> Bodies { get; } = new();
        public List<string> ApiKeys { get; } = new();

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Seen.Add($"{request.Method} {request.RequestUri!.AbsolutePath}");
            Bodies.Add(request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken));
            ApiKeys.Add(request.Headers.TryGetValues("X-API-KEY", out var values) ? string.Join(",", values) : string.Empty);
            return _respond(request);
        }
    }
}
