using System.Text.Json;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Diagnostics;
using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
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

    /// <summary>How many identical refusals an item gets before it is given up on.</summary>
    private const int AbandonAfterAttempts = 3;

    /// <summary>
    /// A refusal this item can never recover from on its own: the payload is wrong, or the run
    /// it belongs to is not there. An authentication failure is not on this list - the data is
    /// still good, the token is not, and dropping it would throw away a scan over a fixable
    /// problem.
    /// </summary>
    private static bool IsPermanent(System.Net.HttpStatusCode status) =>
        status is System.Net.HttpStatusCode.BadRequest
            or System.Net.HttpStatusCode.NotFound
            or System.Net.HttpStatusCode.Conflict
            or System.Net.HttpStatusCode.RequestEntityTooLarge
            or System.Net.HttpStatusCode.UnprocessableEntity;

    private readonly IConnectorApi _api;
    private readonly ISpoolStore _spool;
    private readonly ISnmpWalkerFactory _walkers;
    private readonly ConnectorSettings _settings;
    private readonly ConnectorRuntime _runtime;
    private readonly CommandRunner _commands;
    private readonly CommandKeyStore _keys;
    private readonly ILogger<ConnectorWorker> _log;
    private readonly string _agentVersion;
    private DateTimeOffset _sendBlockedUntil;

    public ConnectorWorker(
        IConnectorApi api,
        ISpoolStore spool,
        ISnmpWalkerFactory walkers,
        ConnectorSettings settings,
        ConnectorRuntime runtime,
        CommandRunner commands,
        CommandKeyStore keys,
        ILogger<ConnectorWorker> log)
    {
        _api = api;
        _spool = spool;
        _walkers = walkers;
        _settings = settings;
        _runtime = runtime;
        _commands = commands;
        _keys = keys;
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

                // Anything the server wants doing. Asked every pass rather than on the
                // heartbeat: half a minute of latency is the difference between a button that
                // works and one that looks broken. A refusal here is not a state the panel
                // needs - the heartbeat already carries the agent's health.
                await PollCommandsAsync(stoppingToken);

                if (DateTimeOffset.UtcNow >= _sendBlockedUntil)
                {
                    var spooledBefore = _spool.Count;
                    await FlushAsync(stoppingToken);

                    // A send that worked deletes the spooled file, so the count on disk is right the
                    // moment it happens - but the number the window shows comes from status.json,
                    // which is only rewritten when the agent's state changes. Without this line the
                    // rail kept saying "13 items waiting to be sent" long after the thirteenth had
                    // been delivered, until the next heartbeat fifteen minutes later.
                    if (_spool.Count != spooledBefore)
                    {
                        // The pass worked, so the status says so: idle, with no code and no sentence
                        // left over from a failure that is over.
                        Status.Write(
                            _settings.ResolvedDataDirectory,
                            PassOutcome.Success(
                                _spool.Count,
                                _spool.OldestAt,
                                Status.ReadLastRun(_settings.ResolvedDataDirectory),
                                _settings.ApiBaseUrl));
                    }
                }
            }
            // Only the host's own shutdown token ends the loop. An OperationCanceledException
            // from inside a pass (a probe timeout, for example) is a failed pass, not a stop:
            // treating it as shutdown used to kill the worker while the service stayed Running.
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (ConnectorApiException exception)
            {
                // The tray and the log both need the code, not a stack trace: the code is what
                // the runbook maps to a sentence a technician can act on.
                _log.LogWarning("API refused: {Code} {Message}", exception.Code, exception.Message);
                Status.Write(
                    _settings.ResolvedDataDirectory,
                    PassOutcome.Failure(
                        exception.Code,
                        exception.Message,
                        _spool.Count,
                        _spool.OldestAt,
                        Status.ReadLastRun(_settings.ResolvedDataDirectory),
                        _settings.ApiBaseUrl));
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

            // Wait out the loop, or wake early when someone pressed "Scan now" in the
            // connector window: the request is a signal, not a flag, so it starts in about a
            // second rather than at the end of the thirty.
            var requested = await _runtime.WaitForRequestAsync(TimeSpan.FromSeconds(30), stoppingToken);
            if (requested)
            {
                nextScan = DateTimeOffset.UtcNow;
            }
        }
    }

    /// <summary>
    /// "Anything for me?" - and doing it.
    ///
    /// The first answer after enrolment (or after the server rotated the key) carries the key
    /// this machine's orders are signed with. It is written to disk before the command is
    /// checked, so the very command that arrives with it verifies.
    /// </summary>
    private async Task PollCommandsAsync(CancellationToken cancellationToken)
    {
        NextCommandResponse answer;
        try
        {
            answer = await _api.NextCommandAsync(cancellationToken);
        }
        catch (ConnectorApiException exception)
        {
            // A refused poll is not a fault worth a status write: the next pass asks again.
            _log.LogDebug("No command this time: {Code} {Message}", exception.Code, exception.Message);
            return;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            _log.LogWarning("Could not ask the server for work: {Message}", exception.Message);
            return;
        }

        if (!string.IsNullOrWhiteSpace(answer.SigningKey))
        {
            _keys.Write(answer.SigningKey);
            _log.LogInformation("The server issued this machine's command key; orders are now verified with it.");
        }

        if (answer.Command is null)
        {
            return;
        }

        _log.LogInformation("The server asked for {Kind} ({Id}).", answer.Command.Kind, answer.Command.Id);
        await _commands.RunAsync(answer.Command, _keys.Read() ?? string.Empty, cancellationToken);
    }

    private async Task HeartbeatAsync(CancellationToken cancellationToken)
    {
        // Whatever the last send did, say so: the state, the server's code and the sentence
        // that goes with it. A heartbeat that reports "send-failed" with a null code is what
        // kept a stalled connector invisible for hours - the panel had the state and none of
        // the reason.
        var status = ConnectorStatus.Read(_settings.ResolvedDataDirectory);
        // The last completed scan, so a heartbeat alone answers "is it scanning, and is it
        // finding anything" without waiting for a run to land.
        var lastScan = LastScan.Read(_settings.ResolvedDataDirectory);

        var response = await _api.HeartbeatAsync(
            new HeartbeatRequest(
                status?.State ?? "idle",
                _spool.Count,
                _spool.OldestAt,
                Status.ReadLastRun(_settings.ResolvedDataDirectory),
                status?.Code,
                _agentVersion,
                status?.Detail,
                lastScan?.RunKey,
                lastScan?.DevicesIdentified),
            cancellationToken);

        // A successful authenticated call proves the token is currently accepted.
        _sendBlockedUntil = DateTimeOffset.MinValue;

        // Sending the heartbeat is not a scan, so it must not clear a scan's failure: it used
        // to write "idle" here unconditionally, which erased a fault the heartbeat had just
        // reported and left the next one saying everything was fine. It refreshes the counts
        // and keeps the state, the code and the sentence it just sent.
        Status.Write(
            _settings.ResolvedDataDirectory,
            status?.State ?? "idle",
            status?.Code,
            _spool.Count,
            _spool.OldestAt,
            status?.Detail,
            _settings.ApiBaseUrl);

        if (response.ScanRequested)
        {
            _log.LogInformation("The server asked for a scan; requesting it now.");
            _runtime.RequestScan();
        }
    }

    /// <summary>
    /// The SNMP credentials, or null when this machine has none yet. SNMP is enrichment, so a
    /// machine without a community string still sweeps and still reports what it found; the
    /// absence is a log line, not a state.
    /// </summary>
    private async Task<SnmpCredentials?> LoadCredentialsAsync()
    {
        try
        {
            return await SnmpCredentialsProvider.LoadAsync(_settings.ResolvedDataDirectory);
        }
        catch (Exception exception) when (exception is InvalidOperationException or IOException or JsonException or UnauthorizedAccessException)
        {
            _log.LogInformation(
                "No usable SNMP credentials ({Message}); this run sweeps without SNMP.",
                exception.Message);
            return null;
        }
    }

    private async Task ScanAsync(CancellationToken cancellationToken)
    {
        var handshake = await _api.HandshakeAsync(
            new HandshakeRequest(_agentVersion, _spool.Count, Status.ReadLastRun(_settings.ResolvedDataDirectory)),
            cancellationToken);

        _sendBlockedUntil = DateTimeOffset.MinValue;

        if (handshake.Consent is null)
        {
            // No consent is a normal state, not an error: the site simply has not been allowed
            // to be scanned, and the tray says so in a sentence a person can act on.
            _log.LogInformation("No consent for site {SiteId}; not scanning.", _settings.SiteId);
            Status.Write(_settings.ResolvedDataDirectory, "no-consent", "NO_CONSENT", _spool.Count, _spool.OldestAt, null, _settings.ApiBaseUrl);
            return;
        }

        if (handshake.Consent.ExpiresAt is { } expiresAt && expiresAt <= DateTimeOffset.UtcNow)
        {
            _log.LogWarning("Consent {ConsentId} expired at {ExpiresAt}.", handshake.Consent.Id, expiresAt);
            Status.Write(_settings.ResolvedDataDirectory, "no-consent", "CONSENT_EXPIRED", _spool.Count, _spool.OldestAt, null, _settings.ApiBaseUrl);
            return;
        }

        // SNMP is enrichment, not a precondition. No community string on this machine, or v2c
        // turned off for the tenant, means the walk is skipped - the sweep still runs and the
        // devices it finds are still reported. `snmp-config` is a thing a person sets once, and
        // its absence must not look like a broken install.
        var credentials = await LoadCredentialsAsync();
        if (credentials is not null &&
            string.Equals(credentials.Version, "2c", StringComparison.OrdinalIgnoreCase) &&
            !handshake.SnmpV2cAllowed)
        {
            // v2c is off unless an admin turned it on for this tenant (D7). Refusing here means
            // the customer's setting is respected by the agent that holds the credential, not
            // only by the server that never sees it.
            _log.LogWarning("SNMP v2c is not allowed for this tenant; sweeping without SNMP.");
            credentials = null;
        }

        var scope = SubnetScope.Parse(handshake.Consent.Subnets);
        var runId = Guid.NewGuid().ToString("D");
        var startedAt = DateTimeOffset.UtcNow;

        Status.Write(_settings.ResolvedDataDirectory, "scanning", null, _spool.Count, _spool.OldestAt, null, _settings.ApiBaseUrl);
        _runtime.EnterScan();

        try
        {
            var targets = scope.Hosts().Select(address => address.ToString()).ToList();

            // Ping and ARP first: a phone, a printer or a router that has never spoken SNMP is
            // still a device on this network, and it belongs on the list of what was found.
            var sweep = await new HostSweep(
                    scope,
                    new WindowsSweeper(),
                    _settings.MaxConcurrentDevices,
                    _settings.MaxPacketsPerSecond)
                .ExecuteAsync(targets, cancellationToken);

            // The walk then runs only against addresses that answered, to add the name, the
            // interfaces, the addresses, the neighbours and the serial number.
            var walked = new List<DiscoveredDevice>();
            var refusals = new List<DiscoveryRefusal>();
            var errors = 0;

            if (credentials is not null)
            {
                var run = new DiscoveryRun(scope, _walkers.Create(credentials), new SystemClock());
                var answered = sweep.Candidates.Where(candidate => candidate.AnsweredIcmp)
                    .Select(candidate => candidate.Address)
                    .ToList();

                var snmp = await run.ExecuteAsync(answered, runId, cancellationToken);
                walked.AddRange(snmp.Devices);
                refusals.AddRange(snmp.Refusals);
                errors = snmp.Errors;
            }

            var devices = Merge(sweep, walked);

            // The ladder runs after the sweep, because the sweep's own ARP table is where a MAC
            // comes from and the registry turns that into a maker. None of these probes needs a
            // credential, so this runs whether or not a community string is configured: a
            // connector with no SNMP still finds the printer behind the till and the camera in
            // the lobby, it just cannot read their names over SNMP as well.
            var macs = sweep.Candidates
                .Where(candidate => candidate.Mac is not null)
                .ToDictionary(
                    candidate => candidate.Address,
                    candidate => candidate.Mac!,
                    StringComparer.OrdinalIgnoreCase);

            var ladder = new LadderProbes(
                new UdpMulticastExchange(),
                new HttpReader(),
                new TcpPortScanner(),
                names: new NameResolvers());

            var answers = await ladder.CollectAsync(targets, cancellationToken) with { MacsByAddress = macs };
            if (answers.CeilingReached)
            {
                // A partial picture that says it is partial. The sweep still ran; the probes did
                // not reach every address, and the run has to carry that.
                refusals.Add(new DiscoveryRefusal(
                    "the discovery probes",
                    $"stopped at the time limit; {answers.AddressesNotAsked} addresses were not asked"));
            }

            devices = LadderAttach.Apply(devices, LadderMerge.Merge(answers));

            // A device that answered only ping and ARP still has a MAC in the ARP cache, and
            // the IEEE registry can name its maker. Without this, a router or switch that
            // speaks no discovery protocol showed up as "device at 10.0.0.1" with no clue
            // what it is, both here and on the server.
            devices = devices
                .Select(device => device.Vendor is null && MacVendor.Value(device.Mac) is { } vendor
                    ? device with { Vendor = vendor.Value, Values = device.Values.Append(vendor).ToList() }
                    : device)
                .Select(DeviceTypes.Enrich)
                .ToList();

            var result = new DiscoveryRunResult
            {
                RunId = runId,
                StartedAt = startedAt,
                FinishedAt = DateTimeOffset.UtcNow,
                Devices = devices,
                HostsProbed = sweep.Probed,
                HostsResponding = devices.Count,
                Errors = errors,
                Refusals = refusals,
            };

            // What the window lists, written before the run is sent: the person who pressed
            // Scan now should see the devices even if the upload is the part that fails.
            WriteLastScan(result, sweep, handshake.Consent.Subnets);

            var report = new RunReport
            {
                RunId = runId,
                StartedAt = result.StartedAt,
                FinishedAt = result.FinishedAt,
                AgentVersion = _agentVersion,
                ConsentId = handshake.Consent.Id,
                Subnets = handshake.Consent.Subnets,
                // Probed and responding are the ping pass; identified is everything reported,
                // including the devices only the ARP cache knew, which is the point of the sweep.
                Stats = new RunStats(sweep.Probed, sweep.AnsweredIcmp, result.Devices.Count, result.Errors),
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

            Status.Write(_settings.ResolvedDataDirectory, "idle", null, _spool.Count, _spool.OldestAt, null, _settings.ApiBaseUrl);
            Status.WriteLastRun(_settings.ResolvedDataDirectory, result.FinishedAt);
        }
        finally
        {
            _runtime.LeaveScan();
        }
    }

    /// <summary>
    /// The last scan as the window lists it: the numbers, and the devices behind them.
    ///
    /// status.json carries counts and a state, which cannot answer "what did it find?". This
    /// file can, and it is written whatever happens to the upload.
    /// </summary>
    private void WriteLastScan(DiscoveryRunResult result, SweepResult sweep, IReadOnlyList<string> subnets)
    {
        var lastScan = new LastScan(
            result.StartedAt,
            result.FinishedAt,
            sweep.Probed,
            sweep.AnsweredIcmp,
            result.Devices.Count,
            result.Errors,
            subnets,
            result.Devices
                .Select(device => DescribeDevice(device))
                .ToList(),
            RunKey: result.RunId);

        try
        {
            Directory.CreateDirectory(_settings.ResolvedDataDirectory);
            File.WriteAllText(LastScan.PathFor(_settings.ResolvedDataDirectory), JsonSerializer.Serialize(lastScan, Json));
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            // The window loses its device list; the scan itself is still reported to the server.
            _log.LogWarning("Could not write last-scan.json: {Message}", exception.Message);
        }
    }

    /// <summary>
    /// One row for the connector window, built from everything the pass learned about the
    /// device, not just SNMP. Without this the window showed "device at 10.0.0.x" and
    /// "ping and ARP" for a camera or printer that mDNS or WS-Discovery had named.
    /// </summary>
    private static LastScanDevice DescribeDevice(DiscoveredDevice device)
    {
        var methods = new List<string> { DiscoveryMethodNames.Describe(device.Method) };
        foreach (var value in device.Values)
        {
            var word = DiscoveryMethodNames.Describe(value.Method);
            if (!methods.Contains(word, StringComparer.Ordinal))
            {
                methods.Add(word);
            }
        }

        return new LastScanDevice(
            device.Address,
            device.Mac,
            device.SysName,
            device.Vendor ?? Field(device, "vendor"),
            device.Model ?? Field(device, "model"),
            DiscoveryMethodNames.Of(device.Method),
            device.AnsweredIcmp ?? false,
            Name: device.SysName ?? Field(device, "name"),
            Type: Field(device, "type"),
            Methods: methods);
    }

    private static string? Field(DiscoveredDevice device, string field) =>
        device.Values.FirstOrDefault(value => value.Field == field)?.Value;

    /// <summary>
    /// What the sweep found, enriched where SNMP could name it.
    ///
    /// One row per address. A device that answered SNMP keeps the identity SNMP gave it and
    /// gains the MAC and the ICMP answer; a device that only answered ICMP, or that only the
    /// ARP cache knew, is reported as itself.
    /// </summary>
    private static IReadOnlyList<DiscoveredDevice> Merge(SweepResult sweep, IReadOnlyList<DiscoveredDevice> walked)
    {
        var byAddress = new Dictionary<string, DiscoveredDevice>(StringComparer.Ordinal);
        foreach (var device in walked)
        {
            byAddress[device.Address] = device;
        }

        var devices = new List<DiscoveredDevice>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        foreach (var candidate in sweep.Candidates)
        {
            if (byAddress.TryGetValue(candidate.Address, out var enriched))
            {
                devices.Add(enriched with
                {
                    Mac = enriched.Mac ?? candidate.Mac,
                    AnsweredIcmp = candidate.AnsweredIcmp,
                });
            }
            else
            {
                devices.Add(DeviceIdentifier.FromSweep(candidate));
            }

            seen.Add(candidate.Address);
        }

        foreach (var device in walked)
        {
            // An address that answered SNMP without answering ICMP still belongs on the list.
            if (seen.Add(device.Address))
            {
                devices.Add(device);
            }
        }

        return devices;
    }

    /// <summary>
    /// Sends what the spool holds, oldest first.
    ///
    /// It does not stop at the first refusal. It used to, and one item the server would never
    /// accept - a batch spooled by an older build, filed under a run that does not exist -
    /// stopped every item behind it for good: the agent kept scanning, the count kept saying
    /// thirteen, and nothing was ever delivered. A refusal now costs that item, not the queue.
    ///
    /// A refusal that cannot become a success (a 4xx that is not a rate limit or a timeout) is
    /// given up on after a few attempts and said out loud, because a permanent item that stays
    /// in the spool is a queue that never drains.
    /// </summary>
    private async Task FlushAsync(CancellationToken cancellationToken)
    {
        ConnectorApiException? lastRefusal = null;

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
                _sendBlockedUntil = DateTimeOffset.MinValue;
            }
            catch (JsonException exception)
            {
                // A damaged local item can never be sent; dropping it unblocks the queue.
                _log.LogError(exception, "Dropping damaged spool item {ItemId} ({Kind})", item.Id, item.Kind);
                await _spool.RemoveAsync(item.Id, cancellationToken);
            }
            catch (ConnectorApiException exception) when (RetryPolicy.IsRetryable((int)exception.StatusCode))
            {
                // The server is having a bad moment: keep the item, keep its place, and try the
                // next one rather than blocking everything behind it.
                await _spool.RecordFailureAsync(item.Id, cancellationToken);
                ReportSendFailure(exception, item.Kind);
                lastRefusal = exception;
            }
            catch (ConnectorApiException exception) when (RetryPolicy.IsTerminal((int)exception.StatusCode))
            {
                // Token revoked/expired, consent lapsed, or agent too old: no other queued item
                // will succeed either, and hammering the API is not a recovery.
                await _spool.RecordFailureAsync(item.Id, cancellationToken);
                ReportSendFailure(exception, item.Kind);
                lastRefusal = exception;
                _sendBlockedUntil = DateTimeOffset.UtcNow + TimeSpan.FromMinutes(15);
                _log.LogWarning(
                    "Stopping this send pass after terminal refusal {Code} for {ItemId}; retrying after {BlockedUntil:u}",
                    exception.Code,
                    item.Id,
                    _sendBlockedUntil);
                break;
            }
            catch (ConnectorApiException exception)
            {
                // The server refused this item for a reason that will not change by waiting.
                await _spool.RecordFailureAsync(item.Id, cancellationToken);
                ReportSendFailure(exception, item.Kind);
                lastRefusal = exception;

                _log.LogError(
                    "Item {ItemId} refused ({Attempts} attempts): {Code} {Message}",
                    item.Id,
                    item.Attempts + 1,
                    exception.Code,
                    exception.Message);

                if (IsPermanent(exception.StatusCode) && item.Attempts + 1 >= AbandonAfterAttempts)
                {
                    // It has been refused the same way every time. Keeping it only stops the
                    // queue behind it; the finding is lost either way, and the line above says
                    // exactly what was lost and why.
                    await _spool.RemoveAsync(item.Id, cancellationToken);
                    _log.LogError(
                        "Dropping item {ItemId} after {Attempts} refusals; it will never be accepted as it stands",
                        item.Id,
                        item.Attempts + 1);
                }
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                // A bad local payload or unexpected failure must not wedge the queue.
                await _spool.RecordFailureAsync(item.Id, cancellationToken);
                _log.LogError(exception, "Could not send spool item {ItemId} ({Kind}); leaving it for retry", item.Id, item.Kind);
            }
        }

        if (lastRefusal is not null)
        {
            // One line at the end, so the state says "the last pass could not send" once rather
            // than once per item.
            ReportSendFailure(lastRefusal, "spool");
        }
    }

    /// <summary>
    /// A send that failed is a state, not a silence.
    ///
    /// Nineteen failed attempts once left the tray saying "idle" with nothing in detail, and the
    /// only way to learn why was to read the spool file by hand. The reason belongs where the
    /// technician already looks: status.json carries the server's own code and message, and the
    /// tray shows it.
    /// </summary>
    private void ReportSendFailure(ConnectorApiException exception, string kind)
    {
        var detail = $"{(int)exception.StatusCode} {exception.StatusCode}: {exception.Message}";

        _log.LogWarning(
            "Could not send the {Kind}: {Detail} (server code {Code}). It stays in the spool and is retried.",
            kind,
            detail,
            exception.Code);

        Status.Write(
            _settings.ResolvedDataDirectory,
            "send-failed",
            exception.Code ?? "SEND_FAILED",
            _spool.Count,
            _spool.OldestAt,
            detail,
            _settings.ApiBaseUrl);
    }
}
