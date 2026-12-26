using System.Text.Json;
using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Core.Diagnostics;

/// <summary>
/// What the agent last did, as the tray and the window read it.
///
/// This is the same document the service writes to status.json. It lives in Core so the
/// reader and the writer cannot drift apart, and so a machine running an older agent still
/// reads: every field but the state is optional.
/// </summary>
public sealed record ConnectorStatus(
    string? State,
    string? Code,
    int SpoolDepth,
    DateTimeOffset? OldestSpooledAt,
    DateTimeOffset? LastRunAt,
    DateTimeOffset UpdatedAt,
    string? Detail = null,
    string? ApiBaseUrl = null)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static ConnectorStatus? Read(string dataDirectory) =>
        ReadFile<ConnectorStatus>(Path.Combine(dataDirectory, "status.json"), Json);

    internal static T? ReadFile<T>(string path, JsonSerializerOptions options)
    {
        try
        {
            if (!File.Exists(path))
            {
                return default;
            }

            return JsonSerializer.Deserialize<T>(File.ReadAllText(path), options);
        }
        catch (Exception exception) when (exception is IOException or JsonException or UnauthorizedAccessException)
        {
            // A file that cannot be read is a state the window shows as unknown, not a crash.
            return default;
        }
    }
}

/// <summary>
/// What the status file says after a pass, in one place.
///
/// A successful pass has nothing wrong with it, so it writes "idle" with no code and no
/// sentence. That sounds obvious and it was not what the service did: the success path
/// preserved whatever state was there before and cleared only the reason, so a connector that
/// had one bad minute kept saying "the last pass failed" for fourteen hours with nothing
/// attached - a heartbeat that could not answer "is it working" and a panel with no reason to
/// show. A failure always writes its code and its sentence, and a success always clears both.
/// </summary>
public static class PassOutcome
{
    public static ConnectorStatus Success(
        int spoolDepth,
        DateTimeOffset? oldestSpooledAt,
        DateTimeOffset? lastRunAt,
        string? apiBaseUrl) =>
        new(
            State: "idle",
            Code: null,
            SpoolDepth: spoolDepth,
            OldestSpooledAt: oldestSpooledAt,
            LastRunAt: lastRunAt,
            UpdatedAt: DateTimeOffset.UtcNow,
            Detail: null,
            ApiBaseUrl: apiBaseUrl);

    public static ConnectorStatus Failure(
        string? code,
        string? detail,
        int spoolDepth,
        DateTimeOffset? oldestSpooledAt,
        DateTimeOffset? lastRunAt,
        string? apiBaseUrl) =>
        new(
            State: "error",
            Code: code,
            SpoolDepth: spoolDepth,
            OldestSpooledAt: oldestSpooledAt,
            LastRunAt: lastRunAt,
            UpdatedAt: DateTimeOffset.UtcNow,
            Detail: detail,
            ApiBaseUrl: apiBaseUrl);
}

/// <summary>One device the last scan reported, as the window lists it.</summary>
public sealed record LastScanDevice(
    string Address,
    string? Mac,
    string? SysName,
    string? Vendor,
    string? Model,
    string Method,
    bool AnsweredIcmp,
    // What the discovery ladder learned, beyond SNMP. Optional so older status files still read.
    string? Name = null,
    string? Type = null,
    IReadOnlyList<string>? Methods = null)
{
    /// <summary>
    /// The best name there is, with the type the device announced when we know it: SNMP's
    /// sysName first, then the ladder's own name (mDNS, WS-Discovery, a web page title,
    /// NetBIOS, reverse DNS), then vendor and model, then the type alone.
    /// </summary>
    public string DisplayName
    {
        get
        {
            var head = FirstNonEmpty(SysName, Name, Join(Vendor, Model), Type);
            if (head is null)
            {
                return Mac is null ? Address : $"device at {Address}";
            }

            return string.IsNullOrWhiteSpace(Type) || string.Equals(head, Type, StringComparison.OrdinalIgnoreCase)
                ? head
                : $"{head} ({Type})";
        }
    }

    /// <summary>How the agent came to know this device and its name, in words a technician reads.</summary>
    public string FoundBy
    {
        get
        {
            if (Methods is { Count: > 0 })
            {
                return string.Join(", ", Methods.Select(Word));
            }

            return Word(Method);
        }
    }

    private static string Word(string method) => method switch
    {
        "snmp" => "SNMP",
        "icmp+arp" => "ping and ARP",
        "icmp" => "ping",
        "arp" => "ARP cache",
        _ => method,
    };

    private static string? FirstNonEmpty(params string?[] values) =>
        values.FirstOrDefault(value => !string.IsNullOrWhiteSpace(value));

    private static string? Join(string? vendor, string? model)
    {
        var parts = new[] { vendor, model }.Where(part => !string.IsNullOrWhiteSpace(part)).ToArray();
        return parts.Length == 0 ? null : string.Join(' ', parts);
    }
}

/// <summary>
/// The last scan in full: the numbers, and the devices behind them.
///
/// status.json carries counts; this is what makes "it found something" checkable without
/// opening the web app. Written by the service at the end of every scan, read by the window.
/// </summary>
public sealed record LastScan(
    DateTimeOffset StartedAt,
    DateTimeOffset FinishedAt,
    int HostsProbed,
    int HostsResponding,
    int DevicesIdentified,
    int Errors,
    IReadOnlyList<string> Subnets,
    IReadOnlyList<LastScanDevice> Devices,
    // The run the server knows this scan by. Carried so a heartbeat can say which scan the
    // machine last completed without waiting for the run itself to land.
    string? RunKey = null)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static LastScan? Read(string dataDirectory) =>
        ConnectorStatus.ReadFile<LastScan>(Path.Combine(dataDirectory, "last-scan.json"), Json);

    public static string PathFor(string dataDirectory) => Path.Combine(dataDirectory, "last-scan.json");
}

/// <summary>The method names the agent writes, in one place, so every reader agrees.</summary>
public static class DiscoveryMethodNames
{
    public static string Of(DiscoveryMethod method) => method switch
    {
        DiscoveryMethod.Arp => "arp",
        DiscoveryMethod.Icmp => "icmp",
        DiscoveryMethod.IcmpAndArp => "icmp+arp",
        _ => "snmp",
    };

    /// <summary>The probe that produced a value, in the words the connector window shows.</summary>
    public static string Describe(DiscoveryMethod method) => method switch
    {
        DiscoveryMethod.Snmp => "SNMP",
        DiscoveryMethod.Arp => "ARP cache",
        DiscoveryMethod.Icmp => "ping",
        DiscoveryMethod.IcmpAndArp => "ping and ARP",
        DiscoveryMethod.WsDiscovery => "WS-Discovery",
        DiscoveryMethod.Onvif => "ONVIF",
        DiscoveryMethod.Ssdp => "SSDP",
        DiscoveryMethod.Mdns => "mDNS",
        DiscoveryMethod.PortProbe => "a port probe",
        DiscoveryMethod.ReverseDns => "reverse DNS",
        DiscoveryMethod.NetBios => "NetBIOS",
        DiscoveryMethod.HttpTitle => "its web page",
        DiscoveryMethod.MacOui => "the MAC prefix",
        _ => "discovery",
    };
}

/// <summary>
/// The agent's states in the words a technician needs, in one place, so the tray, the window
/// and the console cannot describe the same state three ways.
/// </summary>
public static class ConnectorState
{
    public static string Describe(string? state) => state switch
    {
        "enrolled" => "enrolled, no scan yet",
        "scanning" => "scanning now",
        "no-consent" => "not allowed to scan this site",
        "no-credentials" => "SNMP credentials are not set",
        "send-failed" => "found devices but could not send them",
        "error" => "the last pass failed",
        "stopped" => "stopped: needs attention",
        "idle" => "idle",
        null or "" => "the service has not reported yet",
        _ => state,
    };
}
