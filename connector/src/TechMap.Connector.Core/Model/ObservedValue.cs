using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Core.Model;

/// <summary>Where a value came from. The three are kept apart because they are not the same fact.</summary>
public enum EvidenceSource
{
    /// <summary>The device itself said it, or it was seen on the wire.</summary>
    Observed = 0,

    /// <summary>A rule turned one fact into another: a MAC prefix says who made the network card.</summary>
    Inferred = 1,

    /// <summary>It is what the product says this kind of device is, not what this one said.</summary>
    Documented = 2,
}

/// <summary>
/// One field of a device, with where it came from and which probe produced it.
///
/// A model read from a printer's own IPP attributes and a model guessed from its MAC prefix are
/// not the same fact. A screen that shows both the same way teaches a technician to trust the
/// wrong one, so the source travels with the value instead of being reconstructed later from
/// whichever probe happened to run last.
/// </summary>
public sealed record ObservedValue
{
    /// <summary>Which field this is: "model", "vendor", "name".</summary>
    public required string Field { get; init; }

    public required string Value { get; init; }

    public required EvidenceSource Source { get; init; }

    public required DiscoveryMethod Method { get; init; }

    /// <summary>What exactly said so, in words a technician can check: an OID, an attribute name, a port.</summary>
    public string? Detail { get; init; }

    /// <summary>The value and its source as one sentence, for a person rather than a table.</summary>
    public string Describe() => Source switch
    {
        EvidenceSource.Observed => Detail is null
            ? $"{Value} (observed by {MethodName})"
            : $"{Value} (observed by {MethodName}: {Detail})",
        EvidenceSource.Inferred => Detail is null
            ? $"{Value} (inferred by {MethodName})"
            : $"{Value} (inferred by {MethodName}: {Detail})",
        _ => Detail is null
            ? $"{Value} (documented, not read from this device)"
            : $"{Value} (documented, not read from this device: {Detail})",
    };

    private string MethodName => Method switch
    {
        DiscoveryMethod.Snmp => "SNMP",
        DiscoveryMethod.Arp => "the ARP cache",
        DiscoveryMethod.Icmp => "an ICMP reply",
        DiscoveryMethod.IcmpAndArp => "an ICMP reply and the ARP cache",
        DiscoveryMethod.WsDiscovery => "WS-Discovery",
        DiscoveryMethod.Onvif => "ONVIF",
        DiscoveryMethod.Ssdp => "SSDP",
        DiscoveryMethod.Mdns => "mDNS",
        DiscoveryMethod.PortProbe => "a port probe",
        DiscoveryMethod.ReverseDns => "reverse DNS",
        DiscoveryMethod.NetBios => "NetBIOS",
        DiscoveryMethod.HttpTitle => "its own web page",
        DiscoveryMethod.MacOui => "the MAC prefix",
        _ => "an unnamed method",
    };
}
