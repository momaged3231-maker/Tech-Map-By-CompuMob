using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Matching;

/// <summary>A documented asset, reduced to the fields matching needs.</summary>
public sealed record DocumentedAsset
{
    public required string AssetId { get; init; }

    public string? AssetTag { get; init; }

    public string? Name { get; init; }

    public string? SerialNumber { get; init; }

    public string? Model { get; init; }

    /// <summary>Normalised MACs of the asset's documented interfaces.</summary>
    public IReadOnlyList<string> InterfaceMacs { get; init; } = Array.Empty<string>();
}

public enum CandidateState
{
    /// <summary>Nothing documented looks like this device.</summary>
    New = 0,

    /// <summary>A documented asset is this device, and every field agrees.</summary>
    Matched = 1,

    /// <summary>A documented asset is this device, but some fields disagree.</summary>
    Conflicting = 2,
}

public enum MatchStrength
{
    None = 0,

    /// <summary>Same serial number. Certain.</summary>
    Serial = 1,

    /// <summary>Same MAC on an interface. Certain.</summary>
    Mac = 2,

    /// <summary>Same name. A suggestion, never a match: two sites can both have "sw-01".</summary>
    Name = 3,
}

public sealed record FieldChange(string Field, string? Documented, string? Observed);

public sealed record MatchResult
{
    public required CandidateState State { get; init; }

    public required MatchStrength Strength { get; init; }

    public string? AssetId { get; init; }

    /// <summary>The field-level proposal a person decides on; empty when everything agrees.</summary>
    public IReadOnlyList<FieldChange> Diff { get; init; } = Array.Empty<FieldChange>();
}

/// <summary>
/// Matching an observation to a documented asset, in the order the specification fixes:
/// serial before MAC before a name suggestion.
///
/// The matcher never decides that something is true about a documented asset. It decides
/// which asset the device probably is, and what the differences are; a person accepts them
/// one at a time.
/// </summary>
public static class CandidateMatcher
{
    public static MatchResult Match(DiscoveredDevice device, IReadOnlyList<DocumentedAsset> documented)
    {
        var serial = DeviceIdentifier.Normalise(device.ChassisSerial);
        if (serial is not null)
        {
            var bySerial = documented.FirstOrDefault(asset =>
                asset.SerialNumber is not null &&
                string.Equals(asset.SerialNumber.Trim(), serial, StringComparison.OrdinalIgnoreCase));

            if (bySerial is not null)
            {
                return Compare(device, bySerial, MatchStrength.Serial);
            }
        }

        var deviceMacs = device.Interfaces
            .Select(iface => iface.Mac)
            .Where(mac => mac is not null)
            .Select(mac => mac!)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (deviceMacs.Count > 0)
        {
            var byMac = documented.FirstOrDefault(asset => asset.InterfaceMacs.Any(mac => deviceMacs.Contains(mac)));
            if (byMac is not null)
            {
                return Compare(device, byMac, MatchStrength.Mac);
            }
        }

        var byName = documented.FirstOrDefault(asset =>
            asset.Name is not null &&
            device.SysName is not null &&
            string.Equals(asset.Name.Trim(), device.SysName, StringComparison.OrdinalIgnoreCase));

        if (byName is not null)
        {
            // A shared name is a hint, not an identity: the candidate comes back as new, with
            // the asset offered as an alternative for a person to pick.
            return new MatchResult { State = CandidateState.New, Strength = MatchStrength.Name };
        }

        return new MatchResult { State = CandidateState.New, Strength = MatchStrength.None };
    }

    private static MatchResult Compare(DiscoveredDevice device, DocumentedAsset asset, MatchStrength strength)
    {
        var diff = new List<FieldChange>();

        if (device.ChassisSerial is not null &&
            !string.Equals(asset.SerialNumber?.Trim(), device.ChassisSerial, StringComparison.OrdinalIgnoreCase))
        {
            diff.Add(new FieldChange("serialNumber", asset.SerialNumber, device.ChassisSerial));
        }

        if (device.SysName is not null && !string.Equals(asset.Name?.Trim(), device.SysName, StringComparison.Ordinal))
        {
            diff.Add(new FieldChange("name", asset.Name, device.SysName));
        }

        if (device.Model is not null && !string.Equals(asset.Model?.Trim(), device.Model, StringComparison.OrdinalIgnoreCase))
        {
            diff.Add(new FieldChange("model", asset.Model, device.Model));
        }

        var documentedMacs = asset.InterfaceMacs
            .Where(mac => mac is not null)
            .Select(mac => mac.ToLowerInvariant())
            .ToHashSet();
        var undocumented = device.Interfaces
            .Where(iface => iface.Mac is not null && !documentedMacs.Contains(iface.Mac))
            .Select(iface => iface.Name)
            .ToList();

        if (undocumented.Count > 0)
        {
            diff.Add(new FieldChange("interfaces", null, string.Join(", ", undocumented)));
        }

        return new MatchResult
        {
            State = diff.Count == 0 ? CandidateState.Matched : CandidateState.Conflicting,
            Strength = strength,
            AssetId = asset.AssetId,
            Diff = diff,
        };
    }
}
