namespace TechMap.Connector.Core.Model;

/// <summary>
/// A neighbour a device reported over LLDP. Reported, never scanned: an address learned
/// this way is evidence that something is there, not permission to probe it.
/// </summary>
public sealed record ObservedNeighbour
{
    public required string LocalPort { get; init; }

    public required string RemoteChassisId { get; init; }

    public string? RemotePortId { get; init; }

    public string? RemoteSysName { get; init; }

    /// <summary>"lldp" today; the field exists so a later protocol does not change the shape.</summary>
    public required string Protocol { get; init; }
}
