using System.Text.Json;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Spool;

namespace TechMap.Connector.Service;

/// <summary>
/// The loop: handshake, heartbeat, and - only with a valid consent - a scan, then send what
/// the spool holds.
///
/// The order matters. Nothing is scanned before a handshake has returned a consent that
/// covers the ranges, and nothing is sent before it was written to the spool, so a crash in
/// the middle of a send costs a retry rather than a finding.
/// </summary>
public sealed class ConnectorWorker : BackgroundService
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IConnectorApi _api;
    private readonly ISpoolStore _spool;
    private readonly ISnmpWalkerFactory _walkers;
    private readonly ConnectorSettings _settings;
    private readonly ILogger<ConnectorWorker> _log;
    private readonly string _agentVersion;

    public ConnectorWorker(
        IConnectorApi api,
        ISpoolStore spool,
        ISnmpWalkerFactory walkers,
        ConnectorSettings settings,
        ILogger<ConnectorWorker> log)
    {
        _api = api;
        _spool = spool;
        _walkers = walkers;
        _settings = settings;
        _log = log;
        _agentVersion = typeof(ConnectorWorker).Assembly.GetName().Version?.ToString() ?? "0.0.0";
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var heartbeatEvery = TimeSpan.FromMinutes(_settings.HeartbeatMinutes);
        var scanEvery = TimeSpan.FromMinutes(_settings.ScanIntervalMinutes);
        var nextHeartbeat = DateTimeOffset.UtcNow;
        var nextScan = DateTimeOffset.UtcNow;

        while (!stoppingToken.IsCancellationRequested)
        {
            var now = DateTimeOffset.UtcNow;

            try
            {
                if (now >= nextHeartbeat)
                {
                    nextHeartbeat = now + heartbeatEvery;
                    await HeartbeatAsync(stoppingToken);
                }

                if (now >= nextScan)
                {
                    nextScan = now + scanEvery;
                    await ScanAsync(stoppingToken);
                }

                await FlushAsync(stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (ConnectorApiException exception)
            {
                // The tray and the log both need the code, not a stack trace: the code is what
                // the runbook maps to a sentence a technician can act on.
                _log.LogWarning("API refused: {Code} {Message}", exception.Code, exception.Message);
                Status.Write(_settings.ResolvedDataDirectory, "stopped", exception.Code, _spool.Count, _spool.OldestAt);
            }
            catch (Exception exception)
            {
                // A background service that lets an exception out stops the whole host, and a
                // service that has stopped looks exactly like a broken install. Anything
                // unexpected is said in the log and in the status file, and the loop keeps its
                // cadence instead of taking the process down with it.
                _log.LogError(exception, "The connector loop failed; it will try again on the next pass.");
                Status.Write(
                    _settings.ResolvedDataDirectory,
                    "stopped",
                    "LOOP_FAILED",
                    _spool.Count,
                    _spool.OldestAt,
                    exception.Message,
                    _settings.ApiBaseUrl);
            }

            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }

    private async Task HeartbeatAsync(CancellationToken cancellationToken)
    {
        var response = await _api.HeartbeatAsync(
            new HeartbeatRequest(
                Status.ReadState(_settings.ResolvedDataDirectory) ?? "idle",
                _spool.Count,
                _spool.OldestAt,
                Status.ReadLastRun(_settings.ResolvedDataDirectory),
                null,
                _agentVersion),
            cancellationToken);

        Status.Write(_settings.ResolvedDataDirectory, "idle", null, _spool.Count, _spool.OldestAt);

        if (response.ScanRequested)
        {
            _log.LogInformation("The server asked for a scan; it will run on the next loop.");
        }
    }

    /// <summary>
    /// The SNMP credentials, or null when this machine has none yet - in which case the status
    /// file already says so and the scan is skipped.
    /// </summary>
    private async Task<SnmpCredentials?> LoadCredentialsAsync()
    {
        try
        {
            return await SnmpCredentialsProvider.LoadAsync(_settings.ResolvedDataDirectory);
        }
        catch (Exception exception) when (exception is InvalidOperationException or IOException or JsonException or UnauthorizedAccessException)
        {
            _log.LogWarning("No usable SNMP credentials: {Message}", exception.Message);
            Status.Write(
                _settings.ResolvedDataDirectory,
                "no-credentials",
                "SNMP_CREDENTIALS_MISSING",
                _spool.Count,
                _spool.OldestAt,
                exception.Message,
                null);
            return null;
        }
    }

    private async Task ScanAsync(CancellationToken cancellationToken)
    {
        var handshake = await _api.HandshakeAsync(
            new HandshakeRequest(_agentVersion, _spool.Count, Status.ReadLastRun(_settings.ResolvedDataDirectory)),
            cancellationToken);

        if (handshake.Consent is null)
        {
            // No consent is a normal state, not an error: the site simply has not been allowed
            // to be scanned, and the tray says so in a sentence a person can act on.
            _log.LogInformation("No consent for site {SiteId}; not scanning.", _settings.SiteId);
            Status.Write(_settings.ResolvedDataDirectory, "no-consent", "NO_CONSENT", _spool.Count, _spool.OldestAt);
            return;
        }

        if (handshake.Consent.ExpiresAt is { } expiresAt && expiresAt <= DateTimeOffset.UtcNow)
        {
            _log.LogWarning("Consent {ConsentId} expired at {ExpiresAt}.", handshake.Consent.Id, expiresAt);
            Status.Write(_settings.ResolvedDataDirectory, "no-consent", "CONSENT_EXPIRED", _spool.Count, _spool.OldestAt);
            return;
        }

        var credentials = await LoadCredentialsAsync();
        if (credentials is null)
        {
            // No community string on this machine yet is a thing a person sets once, with
            // `snmp-config`. It is not a reason to stop the service and it must not read as a
            // broken install in the tray, so it is a state with a sentence.
            return;
        }
        if (string.Equals(credentials.Version, "2c", StringComparison.OrdinalIgnoreCase) && !handshake.SnmpV2cAllowed)
        {
            // v2c is off unless an admin turned it on for this tenant (D7). Refusing here means
            // the customer's setting is respected by the agent that holds the credential, not
            // only by the server that never sees it.
            _log.LogWarning("SNMP v2c is not allowed for this tenant; not scanning.");
            Status.Write(_settings.ResolvedDataDirectory, "v2c-not-allowed", "SNMP_V2C_NOT_ALLOWED", _spool.Count, _spool.OldestAt);
            return;
        }

        var scope = SubnetScope.Parse(handshake.Consent.Subnets);
        var walker = _walkers.Create(credentials);
        var run = new DiscoveryRun(scope, walker, new SystemClock());
        var runId = Guid.NewGuid().ToString("D");

        Status.Write(_settings.ResolvedDataDirectory, "scanning", null, _spool.Count, _spool.OldestAt);

        var targets = scope.Hosts().Select(address => address.ToString()).ToList();
        var result = await run.ExecuteAsync(targets, runId, cancellationToken);

        var report = new RunReport
        {
            RunId = runId,
            StartedAt = result.StartedAt,
            FinishedAt = result.FinishedAt,
            AgentVersion = _agentVersion,
            ConsentId = handshake.Consent.Id,
            Subnets = handshake.Consent.Subnets,
            Stats = new RunStats(result.HostsProbed, result.HostsResponding, result.Devices.Count, result.Errors),
            Gaps = (await _spool.DrainGapsAsync(cancellationToken))
                .Select(gap => new RunGap("spool_dropped", gap.Count, gap.OldestDroppedAt))
                .ToList(),
            AgentClockAtStart = DateTimeOffset.UtcNow,
        };

        // The run is spooled before it is sent: a crash between the scan and the send must cost
        // a retry, not the finding.
        await _spool.EnqueueAsync("run", JsonSerializer.Serialize(report, Json), cancellationToken);

        var observations = Observations.From(result, handshake.Consent.Id);
        await _spool.EnqueueAsync("observations", JsonSerializer.Serialize(observations, Json), cancellationToken);

        Status.Write(_settings.ResolvedDataDirectory, "idle", null, _spool.Count, _spool.OldestAt);
        Status.WriteLastRun(_settings.ResolvedDataDirectory, result.FinishedAt);
    }

    /// <summary>Sends what the spool holds, oldest first, stopping at the first refusal.</summary>
    private async Task FlushAsync(CancellationToken cancellationToken)
    {
        foreach (var item in await _spool.PeekAsync(10, cancellationToken))
        {
            try
            {
                if (item.Kind == "run")
                {
                    var report = JsonSerializer.Deserialize<RunReport>(item.Json, Json);
                    if (report is not null)
                    {
                        await _api.ReportRunAsync(report, cancellationToken);
                    }
                }
                else if (item.Kind == "observations")
                {
                    var batch = JsonSerializer.Deserialize<ObservationBatch>(item.Json, Json);
                    if (batch is not null && !string.IsNullOrEmpty(batch.RunId))
                    {
                        // The route is keyed by the run the server stored, not by the batch id.
                        await _api.SendObservationsAsync(batch.RunId, batch, cancellationToken);
                    }
                    else if (batch is not null)
                    {
                        // Spooled by a build that never recorded the run key: there is no run
                        // to file it under, so it cannot ever be delivered. Say so and let the
                        // queue move on rather than wedge behind it.
                        _log.LogError(
                            "Dropping observation batch {BatchId}: it carries no run id",
                            batch.BatchId);
                    }
                }

                await _spool.RemoveAsync(item.Id, cancellationToken);
            }
            catch (ConnectorApiException exception) when (RetryPolicy.IsRetryable((int)exception.StatusCode))
            {
                await _spool.RecordFailureAsync(item.Id, cancellationToken);
                return;
            }
            catch (ConnectorApiException exception)
            {
                // The server refused this item for a reason that will not change: keep it, stop
                // sending, and let a person look. A bug must not wedge the queue silently.
                await _spool.RecordFailureAsync(item.Id, cancellationToken);
                _log.LogError("Item {ItemId} refused: {Code} {Message}", item.Id, exception.Code, exception.Message);
                return;
            }
        }
    }
}
