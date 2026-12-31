using System.Net;
using System.Text;
using TechMap.Connector.Core.RouterManagement;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The Omada driver, tested against a stand-in controller.
///
/// What this proves: it asks for a token with the client credentials, sends the rename to the
/// documented Open API path with the MAC in the form Omada wants, reads Omada's own error codes,
/// and reports Wi-Fi as unsupported rather than pretending. What it does not prove: that a real
/// controller accepts any of it.
/// </summary>
public sealed class OmadaRouterDriverTests
{
    [Fact]
    public async Task Rename_asks_for_a_token_and_patches_the_client_name()
    {
        var handler = new RecordingHandler(request =>
        {
            var path = request.RequestUri!.AbsolutePath;
            if (path.EndsWith("/openapi/authorize/token", StringComparison.Ordinal))
            {
                return Body("{\"errorCode\":0,\"result\":{\"accessToken\":\"omada-token\"}}");
            }
            return Body("{\"errorCode\":0}");
        });

        var result = await Run(handler, RouterCommandAction.DeviceRename, new Dictionary<string, object?>
        {
            ["mac"] = "aa-bb-cc-dd-ee-01",
            ["name"] = "Cashier PC",
        });

        Assert.Equal(RouterCommandStatus.Succeeded, result.Status);
        Assert.Equal(
            new[]
            {
                "POST /openapi/authorize/token",
                "PATCH /openapi/v1/ctrl-1/sites/site-1/clients/AA-BB-CC-DD-EE-01/name",
            },
            handler.Seen.ToArray());
        Assert.Equal("{\"name\":\"Cashier PC\"}", handler.Bodies[1]);
        Assert.Equal("AccessToken=omada-token", handler.Authorizations[1]);
    }

    [Fact]
    public async Task A_client_the_site_has_never_seen_is_explained_in_words()
    {
        var handler = new RecordingHandler(request =>
            request.RequestUri!.AbsolutePath.EndsWith("/openapi/authorize/token", StringComparison.Ordinal)
                ? Body("{\"errorCode\":0,\"result\":{\"accessToken\":\"omada-token\"}}")
                : Body("{\"errorCode\":-41011}"));

        var result = await Run(handler, RouterCommandAction.DeviceRename,
            new Dictionary<string, object?> { ["mac"] = "AA:BB:CC:DD:EE:01", ["name"] = "x" });

        Assert.Equal(RouterCommandStatus.Failed, result.Status);
        Assert.Contains("has never seen", result.Error);
    }

    [Fact]
    public async Task Wifi_is_reported_as_unsupported_rather_than_attempted()
    {
        var handler = new RecordingHandler(_ => Body("{\"errorCode\":0}"));

        var result = await Run(handler, RouterCommandAction.WifiSet,
            new Dictionary<string, object?> { ["ssid"] = "Guest" });

        Assert.Equal(RouterCommandStatus.Unsupported, result.Status);
        Assert.Contains("does not change Wi-Fi yet", result.UnsupportedReason);
        Assert.Empty(handler.Seen);
    }

    [Fact]
    public void Capabilities_do_not_claim_wifi()
    {
        var driver = new OmadaRouterDriver();
        var capabilities = driver
            .GetCapabilitiesAsync(new RouterSession(Target("ctrl-1", "site-1"), new HttpClient()))
            .GetAwaiter()
            .GetResult();

        Assert.True(capabilities.Supports(RouterCapability.DeviceRename));
        Assert.False(capabilities.Supports(RouterCapability.WifiWrite));
    }

    private static RouterTarget Target(string controllerId, string siteId) => new(
        "omada-1",
        "192.168.0.1",
        null,
        "TP-Link",
        "OC200",
        "https://192.168.0.1:8043",
        "omada",
        "client-id",
        "client-secret",
        null,
        controllerId,
        siteId);

    private static async Task<RouterCommandResult> Run(
        RecordingHandler handler,
        RouterCommandAction action,
        Dictionary<string, object?> payload)
    {
        var session = new RouterSession(Target("ctrl-1", "site-1"), new HttpClient(handler));
        var command = new RouterCommand(action, "omada-1", "idem-omada", payload, DateTimeOffset.UtcNow);
        return await new OmadaRouterDriver().ExecuteAsync(command, session);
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
        public List<string> Authorizations { get; } = new();

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            Seen.Add($"{request.Method} {request.RequestUri!.AbsolutePath}");
            Bodies.Add(request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken));
            Authorizations.Add(request.Headers.TryGetValues("Authorization", out var values) ? string.Join(",", values) : string.Empty);
            return _respond(request);
        }
    }
}
