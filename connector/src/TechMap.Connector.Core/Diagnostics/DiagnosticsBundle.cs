using System.Text.RegularExpressions;

namespace TechMap.Connector.Core.Diagnostics;

/// <summary>Everything a bundle is built from. Files are read by the caller, so this stays testable.</summary>
public sealed record DiagnosticsInput(
    string AgentVersion,
    string MachineName,
    string? OsVersion,
    string ServiceState,
    string? ApiBaseUrl,
    int SpoolDepth,
    DateTimeOffset? OldestSpooledAt,
    ConnectorStatus? Status,
    LastScan? LastScan,
    IReadOnlyList<string> LogLines,
    DateTimeOffset CapturedAt);

/// <summary>
/// The numbers a list shows without opening the bundle, and the bundle itself.
/// </summary>
public sealed record DiagnosticsBundleResult(
    IReadOnlyDictionary<string, object?> Summary,
    IReadOnlyDictionary<string, object?> Payload);

/// <summary>
/// The diagnostic bundle: what a person on the other end needs to answer "why is this machine
/// doing that" without driving to the site.
///
/// What goes in: the versions, the machine, the service state, the last scan and what it found,
/// the agent's own log lines and the reason behind the last failure.
///
/// What never goes in: the site token, the SNMP community string, or any other credential. The
/// bundle is built from named fields rather than by copying the data directory, so a file that
/// holds a secret cannot arrive in it by accident - and anything that looks like a site token in
/// a log line is masked anyway, because a token in an exception message is the one way it could
/// reach a log at all.
/// </summary>
public static partial class DiagnosticsBundle
{
    /// <summary>Enough to see the shape of a failure without turning a report into an archive.</summary>
    public const int MaxLogLines = 200;

    /// <summary>A site token in a sentence is a secret in a report. It is masked, not forwarded.</summary>
    [GeneratedRegex("tm_site_[A-Za-z0-9_-]{8,}")]
    private static partial Regex SiteTokenPattern();

    public static string Redact(string? value) =>
        string.IsNullOrEmpty(value) ? string.Empty : SiteTokenPattern().Replace(value, "tm_site_[redacted]");

    public static DiagnosticsBundleResult Build(DiagnosticsInput input)
    {
        var log = input.LogLines
            .Take(MaxLogLines)
            .Select(Redact)
            .ToList();

        var devices = input.LastScan?.Devices
            .Take(200)
            .Select(device => (object?)new Dictionary<string, object?>
            {
                ["address"] = device.Address,
                ["mac"] = device.Mac,
                ["name"] = device.DisplayName,
                ["vendor"] = device.Vendor,
                ["model"] = device.Model,
                ["method"] = device.Method,
                ["answeredIcmp"] = device.AnsweredIcmp,
            })
            .ToList() ?? new List<object?>();

        var payload = new Dictionary<string, object?>
        {
            ["capturedAt"] = input.CapturedAt,
            ["agentVersion"] = input.AgentVersion,
            ["machineName"] = input.MachineName,
            ["osVersion"] = input.OsVersion,
            ["serviceState"] = input.ServiceState,
            ["apiBaseUrl"] = input.ApiBaseUrl,
            ["spool"] = new Dictionary<string, object?>
            {
                ["depth"] = input.SpoolDepth,
                ["oldestAt"] = input.OldestSpooledAt,
            },
            ["status"] = input.Status is null
                ? null
                : new Dictionary<string, object?>
                {
                    ["state"] = input.Status.State,
                    ["code"] = input.Status.Code,
                    ["detail"] = Redact(input.Status.Detail),
                    ["lastRunAt"] = input.Status.LastRunAt,
                    ["updatedAt"] = input.Status.UpdatedAt,
                },
            ["lastScan"] = input.LastScan is null
                ? null
                : new Dictionary<string, object?>
                {
                    ["runKey"] = input.LastScan.RunKey,
                    ["startedAt"] = input.LastScan.StartedAt,
                    ["finishedAt"] = input.LastScan.FinishedAt,
                    ["hostsProbed"] = input.LastScan.HostsProbed,
                    ["hostsResponding"] = input.LastScan.HostsResponding,
                    ["devicesIdentified"] = input.LastScan.DevicesIdentified,
                    ["errors"] = input.LastScan.Errors,
                    ["subnets"] = input.LastScan.Subnets,
                    ["devices"] = devices,
                },
            ["log"] = log,
        };

        var summary = new Dictionary<string, object?>
        {
            ["agentVersion"] = input.AgentVersion,
            ["machineName"] = input.MachineName,
            ["state"] = input.Status?.State ?? input.ServiceState,
            ["lastRunAt"] = input.LastScan?.FinishedAt,
            ["devicesIdentified"] = input.LastScan?.DevicesIdentified,
            ["spoolDepth"] = input.SpoolDepth,
            ["logLines"] = log.Count,
            ["lastErrorCode"] = input.Status?.Code,
        };

        return new DiagnosticsBundleResult(summary, payload);
    }
}
