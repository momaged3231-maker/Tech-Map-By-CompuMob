using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Core.Model;

/// <summary>How sure the agent is that it knows which device this is.</summary>
public enum IdentityConfidence
{
    /// <summary>Nothing answered that names the device; it is only an address.</summary>
    AddressOnly = 0,

    /// <summary>A sysObjectID and sysDescr that say "a Cisco 2960S", not which one.</summary>
    Fingerprint = 1,

    /// <summary>A chassis MAC.</summary>
    Mac = 2,

    /// <summary>A chassis serial number, the strongest evidence there is.</summary>
    Serial = 3,
}

/// <summary>
/// One device as the agent saw it. This is evidence, not an asset: nothing here is ever
/// written to a documented asset without a person approving the difference.
/// </summary>
public sealed record DiscoveredDevice
{
    /// <summary>
    /// The strongest stable key the agent has: "serial:...", "mac:..." or "addr:...". The
    /// server dedupes on this, so two runs that see the same device do not make two
    /// candidates.
    /// </summary>
    public required string DeviceKey { get; init; }

    public required IdentityConfidence Confidence { get; init; }

    /// <summary>The address the device answered on.</summary>
    public required string Address { get; init; }

    public string? SysName { get; init; }

    public string? SysDescr { get; init; }

    public string? SysObjectId { get; init; }

    public string? ChassisSerial { get; init; }

    public string? Vendor { get; init; }

    public string? Model { get; init; }

    /// <summary>The MAC the sweep found, when the ARP cache or an interface named one.</summary>
    public string? Mac { get; init; }

    /// <summary>Whether the address answered an ICMP echo. Null when no sweep ran.</summary>
    public bool? AnsweredIcmp { get; init; }

    /// <summary>How this device became known, so the review screen can say what the evidence is.</summary>
    public DiscoveryMethod Method { get; init; } = DiscoveryMethod.Snmp;

    /// <summary>
    /// Every value the ladder produced for this device, each still carrying the probe that
    /// produced it. Empty for a device that only answered SNMP, which is its own kind of answer.
    /// </summary>
    public IReadOnlyList<ObservedValue> Values { get; init; } = Array.Empty<ObservedValue>();

    public IReadOnlyList<ObservedInterface> Interfaces { get; init; } = Array.Empty<ObservedInterface>();

    public IReadOnlyList<ObservedNeighbour> Neighbours { get; init; } = Array.Empty<ObservedNeighbour>();
}
