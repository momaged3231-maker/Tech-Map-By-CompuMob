namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// A router device as the registry knows it: identity from discovery, plus the
/// driver that can talk to it.
/// </summary>
public sealed record RouterTarget(
    string DeviceKey,
    string? Address,
    string? Mac,
    string? Vendor,
    string? Model,
    string? BaseUrl,
    string DriverId);
