using System.Text.Json;
using System.Text.Json.Nodes;

namespace TechMap.Connector.Core.Config;

/// <summary>
/// What the window lets a person change, and the file it turns into.
///
/// Three things, because three things are what a technician actually needs at a customer site:
/// where this machine reports, how often it scans, and whether it speaks SNMP. Everything else
/// is set once by the installer or by enrolling.
///
/// The community string is not in this type's output as a value. The window protects it with
/// DPAPI at machine scope before anything is written, so the file this builds carries the
/// ciphertext and never the string - a settings document that held a community string in clear
/// text would be the one thing on the machine worth stealing.
/// </summary>
public sealed record ConnectorSettingsDraft(
    string ApiBaseUrl,
    int ScanIntervalMinutes,
    bool SnmpEnabled,
    string? ProtectedCommunity)
{
    public const int MinimumScanIntervalMinutes = 5;
    public const int MaximumScanIntervalMinutes = 24 * 60;

    /// <summary>Every problem at once, so a person fixes the form in one pass.</summary>
    public IReadOnlyList<string> Validate()
    {
        var problems = new List<string>();

        if (!ApiAddress.TryNormalise(ApiBaseUrl, out _, out var addressProblem))
        {
            problems.Add(addressProblem);
        }

        if (ScanIntervalMinutes < MinimumScanIntervalMinutes || ScanIntervalMinutes > MaximumScanIntervalMinutes)
        {
            problems.Add(
                $"The scan interval must be between {MinimumScanIntervalMinutes} minutes and " +
                $"{MaximumScanIntervalMinutes / 60} hours. A faster loop is a load test, not discovery.");
        }

        if (SnmpEnabled && string.IsNullOrWhiteSpace(ProtectedCommunity))
        {
            problems.Add("SNMP v2c needs a community string. Turn SNMP off to sweep without it.");
        }

        return problems;
    }

    /// <summary>
    /// The <c>settings.json</c> the service reads last, with the two keys this form owns set
    /// and everything already in the file left alone - enrolling writes its own keys there, and
    /// a save from the window must not quietly delete them.
    /// </summary>
    public string ToSettingsJson(string? existing)
    {
        ApiAddress.TryNormalise(ApiBaseUrl, out var address, out _);

        JsonObject root;
        try
        {
            root = string.IsNullOrWhiteSpace(existing)
                ? new JsonObject()
                : JsonNode.Parse(existing) as JsonObject ?? new JsonObject();
        }
        catch (JsonException)
        {
            // A file that cannot be parsed is replaced rather than half-merged: the keys this
            // form owns are written, and the rest was already unusable.
            root = new JsonObject();
        }

        if (root["Connector"] is not JsonObject connector)
        {
            connector = new JsonObject();
            root["Connector"] = connector;
        }

        connector["ApiBaseUrl"] = address;
        connector["ScanIntervalMinutes"] = ScanIntervalMinutes;

        return root.ToJsonString(new JsonSerializerOptions { WriteIndented = true });
    }

    /// <summary>
    /// The <c>snmp.json</c> the service reads, or null when SNMP is off - in which case the
    /// caller removes the file, because a community string left on disk after somebody turned
    /// SNMP off is a secret kept for no reason.
    /// </summary>
    public string? ToSnmpJson() => SnmpEnabled
        ? new JsonObject
        {
            ["version"] = "2c",
            ["communityProtected"] = ProtectedCommunity,
            ["userName"] = null,
            ["authPasswordProtected"] = null,
            ["privacyPasswordProtected"] = null,
        }.ToJsonString(new JsonSerializerOptions { WriteIndented = true })
        : null;
}
