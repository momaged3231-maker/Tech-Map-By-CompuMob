namespace TechMap.Connector.Core.Model;

/// <summary>One interface, as the device described it.</summary>
public sealed record ObservedInterface
{
    public required int Index { get; init; }

    public required string Name { get; init; }

    /// <summary>Normalised lower-case colon-separated MAC, or null for an interface without one.</summary>
    public string? Mac { get; init; }

    public string? Description { get; init; }

    public long? SpeedBitsPerSecond { get; init; }

    public string? OperationalStatus { get; init; }

    /// <summary>The addresses configured on this interface, as the device reported them.</summary>
    public IReadOnlyList<string> Addresses { get; init; } = Array.Empty<string>();
}
