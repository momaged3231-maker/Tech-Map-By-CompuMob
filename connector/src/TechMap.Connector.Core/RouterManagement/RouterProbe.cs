namespace TechMap.Connector.Core.RouterManagement;

/// <summary>What a driver found about a device, from a probe.</summary>
public sealed record RouterProbe(
    string? Vendor,
    string? Model,
    string? Firmware,
    string? Source,
    double Confidence);
