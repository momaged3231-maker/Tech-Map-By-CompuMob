using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using TechMap.Connector.Core.Config;

namespace TechMap.Connector.Core.Api;

public sealed record HandshakeRequest(string AgentVersion, int SpoolDepth, DateTimeOffset? LastRunAt);

/// <summary>The connector endpoints, as the agent needs them.</summary>
public interface IConnectorApi
{
    Task<HandshakeResponse> HandshakeAsync(HandshakeRequest request, CancellationToken cancellationToken);

    Task ReportRunAsync(RunReport report, CancellationToken cancellationToken);

    Task<ObservationBatchResult> SendObservationsAsync(string runId, ObservationBatch batch, CancellationToken cancellationToken);

    Task<HeartbeatResponse> HeartbeatAsync(HeartbeatRequest request, CancellationToken cancellationToken);

    /// <summary>"Anything for me?": the next signed order, or nothing.</summary>
    Task<NextCommandResponse> NextCommandAsync(CancellationToken cancellationToken);

    Task ReportCommandResultAsync(
        string commandId,
        string status,
        string? code,
        string? message,
        CancellationToken cancellationToken);

    Task<ReportAccepted> UploadReportAsync(ReportUploadRequest report, CancellationToken cancellationToken);
}

/// <summary>A failure the caller must tell a person about, rather than retry.</summary>
public sealed class ConnectorApiException : Exception
{
    public ConnectorApiException(HttpStatusCode statusCode, string? code, string message)
        : base(message)
    {
        StatusCode = statusCode;
        Code = code;
    }

    public HttpStatusCode StatusCode { get; }

    /// <summary>The server's own code, e.g. TOKEN_REVOKED or CONSENT_EXPIRED.</summary>
    public string? Code { get; }
}

/// <summary>
/// Talking to the API, outbound only.
///
/// The retry loop lives here rather than in the worker, so every call behaves the same way:
/// retry what is worth retrying, stop on what is not, and never retry something the server
/// has refused with a reason a person needs to read.
/// </summary>
public sealed class ConnectorApiClient : IConnectorApi
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly HttpClient _http;
    private readonly Func<CancellationToken, Task<string?>> _tokenProvider;
    private readonly Func<TimeSpan, CancellationToken, Task> _delay;
    private readonly int _maxAttempts;

    public ConnectorApiClient(
        HttpClient http,
        ConnectorSettings settings,
        Func<CancellationToken, Task<string?>> tokenProvider,
        Func<TimeSpan, CancellationToken, Task>? delay = null,
        int maxAttempts = 6)
    {
        _http = http;
        _tokenProvider = tokenProvider;
        _delay = delay ?? ((span, token) => Task.Delay(span, token));
        _maxAttempts = maxAttempts;

        if (_http.BaseAddress is null && Uri.TryCreate(settings.ApiBaseUrl, UriKind.Absolute, out var baseAddress))
        {
            _http.BaseAddress = baseAddress;
        }
    }

    /// <summary>
    /// The one call made before this machine has a token.
    ///
    /// It is not retried, on purpose: the server consumes the code in the same transaction that
    /// mints the token, so a second attempt after a lost reply would come back CODE_USED even
    /// though a token exists. Failing fast and asking for a new code is the honest outcome, and
    /// it is why this passes maxAttempts: 1.
    /// </summary>
    public Task<EnrollResponse> EnrollAsync(EnrollRequest request, CancellationToken cancellationToken) =>
        PostAsync<EnrollRequest, EnrollResponse>(
            "api/v1/connector/enroll",
            request,
            idempotencyKey: null,
            cancellationToken,
            requireToken: false,
            maxAttempts: 1);

    public Task<HandshakeResponse> HandshakeAsync(HandshakeRequest request, CancellationToken cancellationToken) =>
        PostAsync<HandshakeRequest, HandshakeResponse>("api/v1/connector/handshake", request, null, cancellationToken);

    public async Task ReportRunAsync(RunReport report, CancellationToken cancellationToken)
    {
        await PostAsync<RunReport, RunAccepted>("api/v1/connector/runs", report, report.RunId, cancellationToken);
    }

    public Task<ObservationBatchResult> SendObservationsAsync(
        string runId,
        ObservationBatch batch,
        CancellationToken cancellationToken) =>
        PostAsync<ObservationBatch, ObservationBatchResult>(
            $"api/v1/connector/runs/{runId}/observations",
            batch,
            batch.BatchId,
            cancellationToken);

    public Task<HeartbeatResponse> HeartbeatAsync(HeartbeatRequest request, CancellationToken cancellationToken) =>
        PostAsync<HeartbeatRequest, HeartbeatResponse>("api/v1/connector/heartbeat", request, null, cancellationToken);

    /// <summary>
    /// The control channel's read side. It is a POST because it changes something - the order
    /// it returns is marked delivered in the same statement - and because a GET with a side
    /// effect is the kind of thing a proxy retries on its own.
    /// </summary>
    public Task<NextCommandResponse> NextCommandAsync(CancellationToken cancellationToken) =>
        PostAsync<object, NextCommandResponse>("api/v1/connector/commands/next", new { }, null, cancellationToken);

    public async Task ReportCommandResultAsync(
        string commandId,
        string status,
        string? code,
        string? message,
        CancellationToken cancellationToken)
    {
        await PostAsync<CommandResultRequest, CommandResultEcho>(
            $"api/v1/connector/commands/{commandId}/result",
            new CommandResultRequest(status, code, message),
            null,
            cancellationToken);
    }

    public Task<ReportAccepted> UploadReportAsync(ReportUploadRequest report, CancellationToken cancellationToken) =>
        PostAsync<ReportUploadRequest, ReportAccepted>(
            "api/v1/connector/reports",
            report,
            report.CommandId,
            cancellationToken);

    private async Task<TResponse> PostAsync<TRequest, TResponse>(
        string path,
        TRequest body,
        string? idempotencyKey,
        CancellationToken cancellationToken,
        bool requireToken = true,
        int? maxAttempts = null)
    {
        string? token = null;
        if (requireToken)
        {
            token = await _tokenProvider(cancellationToken);
            if (string.IsNullOrWhiteSpace(token))
            {
                throw new ConnectorApiException(HttpStatusCode.Unauthorized, "TOKEN_MISSING", "This agent has no site token.");
            }
        }

        var attempts = maxAttempts ?? _maxAttempts;
        for (var attempt = 1; ; attempt++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, path)
            {
                Content = JsonContent.Create(body, options: Json),
            };
            if (token is not null)
            {
                request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
            }

            request.Headers.Add("X-Connector-Api-Version", "1");
            if (idempotencyKey is not null)
            {
                request.Headers.Add("Idempotency-Key", idempotencyKey);
            }

            HttpResponseMessage response;
            try
            {
                response = await _http.SendAsync(request, cancellationToken);
            }
            catch (HttpRequestException exception)
            {
                if (attempt >= attempts)
                {
                    throw new ConnectorApiException(HttpStatusCode.ServiceUnavailable, "UNREACHABLE", exception.Message);
                }

                await _delay(RetryPolicy.DelayFor(attempt), cancellationToken);
                continue;
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                // HttpClient.Timeout surfaces as TaskCanceledException/OperationCanceledException
                // that is not the caller's token. Treat it as an unreachable attempt so the same
                // retry/abandon policy applies instead of wedging the flush loop.
                if (attempt >= attempts)
                {
                    throw new ConnectorApiException(HttpStatusCode.GatewayTimeout, "TIMEOUT", "The API did not answer in time.");
                }

                await _delay(RetryPolicy.DelayFor(attempt), cancellationToken);
                continue;
            }

            using (response)
            {
                if (response.IsSuccessStatusCode)
                {
                    // Every connector route answers inside a `data` envelope (enroll, handshake,
                    // heartbeat, runs, observations). Reading the raw body into TResponse left
                    // every one of those calls failing on a missing required property the first
                    // time it met the real server, so the envelope is unwrapped here, once.
                    // The fallback keeps a bare body working if a route ever answers without one.
                    var payloadText = await response.Content.ReadAsStringAsync(cancellationToken);
                    TResponse? accepted;
                    try
                    {
                        using var document = JsonDocument.Parse(payloadText);
                        var payload = document.RootElement.ValueKind == JsonValueKind.Object &&
                                      document.RootElement.TryGetProperty("data", out var data)
                            ? data
                            : document.RootElement;
                        accepted = payload.Deserialize<TResponse>(Json);
                    }
                    catch (JsonException exception)
                    {
                        throw new ConnectorApiException(response.StatusCode, "BAD_RESPONSE", exception.Message);
                    }

                    if (accepted is null)
                    {
                        throw new ConnectorApiException(response.StatusCode, "EMPTY_RESPONSE", "The API answered with nothing.");
                    }

                    return accepted;
                }

                // Named apart from the request above: a deconstruction into `message` here
                // shadowed it, which C# refuses (CS0136).
                var (code, errorMessage) = await ReadErrorAsync(response, cancellationToken);
                var status = (int)response.StatusCode;

                // A terminal status, an unretryable one, or the last attempt all end here; the
                // caller decides whether to keep the item or tell the person.
                if (RetryPolicy.IsTerminal(status) || !RetryPolicy.IsRetryable(status) || attempt >= attempts)
                {
                    throw new ConnectorApiException(response.StatusCode, code, errorMessage);
                }

                // A 429 that names its own delay is obeyed; anything else backs off.
                var wait = response.Headers.RetryAfter?.Delta ?? RetryPolicy.DelayFor(attempt);
                await _delay(wait, cancellationToken);
            }
        }
    }

    private static async Task<(string? Code, string Message)> ReadErrorAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        try
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            using var document = JsonDocument.Parse(body);
            if (document.RootElement.TryGetProperty("error", out var error))
            {
                var code = error.TryGetProperty("code", out var codeElement) ? codeElement.GetString() : null;
                var message = error.TryGetProperty("message", out var messageElement)
                    ? messageElement.GetString()
                    : null;
                return (code, message ?? response.ReasonPhrase ?? "The API refused the request.");
            }
        }
        catch (JsonException)
        {
            // A proxy's HTML error page is not a JSON envelope; the status still says what to do.
        }

        return (null, response.ReasonPhrase ?? "The API refused the request.");
    }

    /// <summary>The run endpoint answers with the accepted run; only its id matters here.</summary>
    public sealed record RunAccepted(string RunId);

    /// <summary>The result endpoint answers with the settled command; the caller already knows.</summary>
    public sealed record CommandResultEcho(string Id, string Status);
}
