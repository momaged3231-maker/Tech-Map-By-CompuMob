namespace TechMap.Connector.Core.Api;

/// <summary>What the installer sends once, with the code a person read off a screen.</summary>
public sealed record EnrollRequest(
    string Code,
    string MachineName,
    string AgentVersion,
    string? OsVersion);

public sealed record EnrollResponse
{
    public required string SiteId { get; init; }

    public required string SiteName { get; init; }

    /// <summary>The only time this value exists on the wire. It is written to token.dat and never logged.</summary>
    public required string Token { get; init; }

    public required DateTimeOffset TokenExpiresAt { get; init; }
}

/// <summary>What the server tells an agent at the start of a session.</summary>
public sealed record HandshakeResponse
{
    public required int ApiVersion { get; init; }

    public required DateTimeOffset ServerTime { get; init; }

    public required SiteInfo Site { get; init; }

    public required DateTimeOffset TokenExpiresAt { get; init; }

    public ConsentInfo? Consent { get; init; }

    public LimitsInfo? Limits { get; init; }

    /// <summary>
    /// Whether this tenant has allowed SNMP v2c. Off unless an admin turned it on for the
    /// tenant (decision D7), so an agent holding a v2c credential refuses the run instead of
    /// quietly using a protocol the tenant does not permit.
    /// </summary>
    public bool SnmpV2cAllowed { get; init; }
}

public sealed record SiteInfo(string Id, string Name, string? TenantName);

public sealed record ConsentInfo(
    string Id,
    string? GrantedBy,
    DateTimeOffset GrantedAt,
    // No term any more: the client either allowed the site or did not, and turning it off is
    // the revocation. A null expiry means no expiry, not expired.
    DateTimeOffset? ExpiresAt,
    IReadOnlyList<string> Subnets,
    string? ScanWindowFromLocal,
    string? ScanWindowToLocal,
    string? TimeZone);

public sealed record LimitsInfo(int MaxSubnetPrefix, int MaxDevicesPerRun, int MaxObservationsPerRequest);

public sealed record RunReport
{
    public required string RunId { get; init; }

    public required DateTimeOffset StartedAt { get; init; }

    public required DateTimeOffset FinishedAt { get; init; }

    public required string AgentVersion { get; init; }

    public string? ConsentId { get; init; }

    public IReadOnlyList<string> Subnets { get; init; } = Array.Empty<string>();

    public required RunStats Stats { get; init; }

    public IReadOnlyList<RunGap> Gaps { get; init; } = Array.Empty<RunGap>();

    /// <summary>
    /// The machine's own clock reading, so a wrong local clock shows up as a fact instead of
    /// silently shifting every observed time.
    /// </summary>
    public DateTimeOffset? AgentClockAtStart { get; init; }
}

public sealed record RunStats(int HostsProbed, int HostsResponding, int DevicesIdentified, int Errors);

public sealed record RunGap(string Kind, int Count, DateTimeOffset? OldestDroppedAt);

public sealed record ObservationBatch
{
    /// <summary>
    /// The run key the server filed this run under - the discovery result's own RunId.
    ///
    /// It is not the same thing as BatchId. BatchId identifies the batch for idempotency and
    /// is composed from the run and the consent; the route the observations are posted to is
    /// keyed by the run the server stored, and it stores <c>input.runId</c> from the run
    /// report. Sending BatchId as the run key is what made every batch answer "Run not found
    /// for this site".
    /// </summary>
    public string? RunId { get; init; }

    public required string BatchId { get; init; }

    public required IReadOnlyList<Observation> Observations { get; init; }
}

public sealed record Observation
{
    public required string ObservationKey { get; init; }

    public required string Kind { get; init; }

    public required string DeviceKey { get; init; }

    public required DateTimeOffset ObservedAt { get; init; }

    public IReadOnlyDictionary<string, string?> Fields { get; init; } = new Dictionary<string, string?>();

    public ObservationSource? Source { get; init; }
}

public sealed record ObservationSource(string Address, string SnmpVersion, string? SysObjectId, string? Method = null);

public sealed record ObservationBatchResult(
    int Accepted,
    int Rejected,
    IReadOnlyList<string> RejectedKeys,
    IReadOnlyList<string> CandidateIds);

public sealed record HeartbeatRequest(
    string State,
    int SpoolDepth,
    DateTimeOffset? OldestSpooledAt,
    DateTimeOffset? LastRunAt,
    string? LastErrorCode,
    string AgentVersion,
    // The sentence that goes with the code, so the panel can say what happened instead of
    // showing a state with no reason. A heartbeat that carries neither means all is well.
    string? LastErrorMessage = null,
    // The last scan this machine completed and how many devices it identified. Two fields, and
    // a heartbeat alone then answers "is it scanning, and is it finding anything" without
    // waiting for a run record to arrive.
    string? LastRunKey = null,
    int? DevicesIdentified = null);

public sealed record HeartbeatResponse(bool ScanRequested, bool RotateNow);
