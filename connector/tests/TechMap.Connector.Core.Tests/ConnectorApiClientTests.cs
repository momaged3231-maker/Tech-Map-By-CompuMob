using System.Net;
using System.Text;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class ConnectorApiClientTests
{
    [Fact]
    public async Task Timeout_is_treated_as_retryable_api_error_not_uncaught_cancellation()
    {
        var handler = new StubHandler(_ => throw new TaskCanceledException("timed out"));
        var client = MakeClient(handler);

        var ex = await Assert.ThrowsAsync<ConnectorApiException>(() =>
            client.HeartbeatAsync(new HeartbeatRequest("idle", 0, null, null, null, "1.2.3"), CancellationToken.None));

        Assert.Equal(HttpStatusCode.GatewayTimeout, ex.StatusCode);
        Assert.Equal("TIMEOUT", ex.Code);
        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task Caller_cancellation_is_not_swallowed_as_timeout()
    {
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        var handler = new StubHandler(_ => throw new OperationCanceledException(cts.Token));
        var client = MakeClient(handler);

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            client.HeartbeatAsync(new HeartbeatRequest("idle", 0, null, null, null, "1.2.3"), cts.Token));
    }

    [Fact]
    public async Task Terminal_401_is_not_retried()
    {
        var handler = new StubHandler(_ => Task.FromResult(JsonResponse(HttpStatusCode.Unauthorized,
            "{\"error\":{\"code\":\"TOKEN_REVOKED\",\"message\":\"revoked\"}}")));
        var client = MakeClient(handler);

        var ex = await Assert.ThrowsAsync<ConnectorApiException>(() =>
            client.HeartbeatAsync(new HeartbeatRequest("idle", 0, null, null, null, "1.2.3"), CancellationToken.None));

        Assert.Equal(HttpStatusCode.Unauthorized, ex.StatusCode);
        Assert.Equal("TOKEN_REVOKED", ex.Code);
        Assert.Equal(1, handler.Calls);
    }

    private static ConnectorApiClient MakeClient(StubHandler handler)
    {
        var http = new HttpClient(handler);
        var settings = new ConnectorSettings { ApiBaseUrl = "https://example.test", SiteId = "site-1" };
        return new ConnectorApiClient(http, settings, _ => Task.FromResult<string?>("token"), (_, _) => Task.CompletedTask, maxAttempts: 2);
    }

    private static HttpResponseMessage JsonResponse(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private sealed class StubHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, Task<HttpResponseMessage>> _respond;
        public StubHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> respond) => _respond = respond;
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return _respond(request);
        }
    }
}
