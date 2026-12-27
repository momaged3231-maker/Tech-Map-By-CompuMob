namespace TechMap.Connector.Core.RouterManagement;

/// <summary>Read-only information a driver can produce.</summary>
public sealed record RouterInfo(
    string? Vendor,
    string? Model,
    string? Firmware,
    string? Hostname,
    string? Source);
