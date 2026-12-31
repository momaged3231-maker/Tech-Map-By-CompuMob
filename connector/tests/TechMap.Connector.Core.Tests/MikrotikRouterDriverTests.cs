using System.Net;
using System.Text;
using TechMap.Connector.Core.RouterManagement;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The MikroTik driver, tested against a stand-in handler that answers the way RouterOS does.
///
/// What this proves: the exact requests the driver sends - paths, bodies, the Basic header, and
/// that a write is refused before any call when there are no stored credentials. What it does
/// not prove: that a real RouterOS accepts them. There is no router on this machine, and the
/// first run against a client's router is what confirms the shapes.
/// </summary>
public sealed class MikrotikRouterDriverTests
{
    [Fact]
    public async Task Rename_writes_the_name_onto_the_lease_with_that_mac()
    {
        var handler = new RecordingHandler(request =>
        {
            if (request.Method == HttpMethod.Get && request.RequestUri!.AbsolutePath == "/rest/ip/dhcp-server/lease")
            {
                return Json("[{\".id\":\"*1\",\"mac-address\":\"AA:BB:CC:DD:EE:01\"}]");
            }

            return Json("{}");
        });

        var result = await Run(handler, RouterCommandAction.DeviceRename, new Dictionary<string, object?>
        {
            ["mac"] = "aa-bb-cc-dd-ee-01",
            ["name"] = "Cashier PC",
        });

        Assert.Equal(RouterCommandStatus.Succeeded, result.Status);
        Assert.Equal(
            new[] { "GET /rest/ip/dhcp-server/lease", "PATCH /rest/ip/dhcp-server/lease/*1" },
            handler.Seen.Select(call => call).ToArray());
        Assert.Equal("{\"comment\":\"Cashier PC\"}", handler.Bodies[1]);
        Assert.Equal(
            "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("admin:router-secret")),
            handler.Authorizations[1]);
        Assert.DoesNotContain("router-secret", handler.Bodies[1]);
    }

    [Fact]
    public async Task Wifi_set_writes_the_ssid_and_the_key_in_two_places()
    {
        var handler = new RecordingHandler(request =>
        {
            var path = request.RequestUri!.AbsolutePath;
            return path switch
            {
                "/rest/interface/wireless" => Json("[{\".id\":\"*2\",\"name\":\"wlan1\",\"security-profile\":\"profile1\"}]"),
                "/rest/interface/wireless/security-profiles" => Json("[{\".id\":\"*3\",\"name\":\"profile1\"}]"),
                _ => Json("{}"),
            };
        });

        var result = await Run(handler, RouterCommandAction.WifiSet, new Dictionary<string, object?>
        {
            ["ssid"] = "CompuMob Guest",
            ["password"] = "new-wifi-secret",
        });

        Assert.Equal(RouterCommandStatus.Succeeded, result.Status);
        Assert.Equal(
            new[]
            {
                "GET /rest/interface/wireless",
                "PATCH /rest/interface/wireless/*2",
                "GET /rest/interface/wireless/security-profiles",
                "PATCH /rest/interface/wireless/security-profiles/*3",
            },
            handler.Seen.ToArray());
        Assert.Equal("{\"ssid\":\"CompuMob Guest\"}", handler.Bodies[1]);
        Assert.Equal("{\"wpa2-pre-shared-key\":\"new-wifi-secret\"}", handler.Bodies[3]);
    }

    [Fact]
    public async Task Wifi_set_does_not_guess_between_two_wireless_interfaces()
    {
        var handler = new RecordingHandler(request =>
            request.RequestUri!.AbsolutePath == "/rest/interface/wireless"
                ? Json("[{\".id\":\"*2\",\"name\":\"wlan1\"},{\".id\":\"*4\",\"name\":\"wlan2\"}]")
                : Json("{}"));

        var result = await Run(handler, RouterCommandAction.WifiSet, new Dictionary<string, object?>
        {
            ["ssid"] = "Guest",
        });

        Assert.Equal(RouterCommandStatus.Failed, result.Status);
        Assert.Contains("more than one wireless interface", result.Error);
        Assert.Single(handler.Seen);
    }

    [Fact]
    public async Task Nothing_is_sent_when_the_router_has_no_stored_credentials()
    {
        var handler = new RecordingHandler(_ => Json("{}"));

        var result = await Run(handler, RouterCommandAction.DeviceRename,
            new Dictionary<string, object?> { ["mac"] = "AA:BB:CC:DD:EE:01", ["name"] = "x" },
            withCredentials: false);

        Assert.Equal(RouterCommandStatus.Failed, result.Status);
        Assert.Contains("no stored credentials", result.Error);
        Assert.Empty(handler.Seen);
    }

    [Fact]
    public void Capabilities_claim_only_what_the_driver_can_do()
    {
        var driver = new MikrotikRouterDriver();
        var capabilities = driver.GetCapabilitiesAsync(Session(new RecordingHandler(_ => Json("{}")))).GetAwaiter().GetResult();

        Assert.True(capabilities.Supports(RouterCapability.InfoRead));
        Assert.True(capabilities.Supports(RouterCapability.WifiWrite));
        Assert.True(capabilities.Supports(RouterCapability.DeviceRename));
        Assert.False(capabilities.Supports(RouterCapability.Reboot));
    }

    private static async Task<RouterCommandResult> Run(
        RecordingHandler handler,
        RouterCommandAction action,
        Dictionary<string, object?> payload,
        bool withCredentials = true)
    {
        var driver = new MikrotikRouterDriver();
        var session = Session(handler, withCredentials);
        var command = new RouterCommand(action, "device-1", "idem-1", payload, DateTimeOffset.UtcNow);
        return await driver.ExecuteAsync(command, session);
    }

    private static RouterSession Session(RecordingHandler handler, bool withCredentials = true)
    {
        var target = new RouterTarget(
            "device-1",
            "192.168.88.1",
            null,
            "MikroTik",
            "hEX",
            "https://192.168.88.1",
            "mikrotik-routeros",
            withCredentials ? "admin" : null,
            withCredentials ? "router-secret" : null);

        return new RouterSession(target, new HttpClient(handler));
    }

    private static HttpResponseMessage Json(string json) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(json, Encoding.UTF8, "application/json"),
    };

    private sealed class RecordingHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _respond;

        public RecordingHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) => _respond = respond;

        public List<string> Seen { get; } = new();
        public List<string> Bodies { get; } = new();
        public List<string> Authorizations { get; } = new();

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Seen.Add($"{request.Method} {request.RequestUri!.AbsolutePath}");
            Bodies.Add(request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken));
            Authorizations.Add(request.Headers.Authorization?.ToString() ?? string.Empty);
            return _respond(request);
        }
    }
}
