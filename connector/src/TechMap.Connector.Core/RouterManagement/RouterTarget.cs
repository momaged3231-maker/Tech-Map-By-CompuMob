namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// A router device as the registry knows it: identity from discovery, plus the
/// driver that can talk to it.
/// </summary>
/// <remarks>
/// The credentials are optional and come from the stored router row, never from a queued
/// command: a command says what to change, never how to get in. A driver that needs them
/// answers <see cref="RouterCommandStatus.Failed"/> with a clear reason when they are absent
/// rather than trying an unauthenticated call and reporting a confusing 401.
/// </remarks>
public sealed record RouterTarget(
    string DeviceKey,
    string? Address,
    string? Mac,
    string? Vendor,
    string? Model,
    string? BaseUrl,
    string DriverId,
    string? Username = null,
    string? Password = null,
    /// <summary>A controller API key, for the vendors that issue one instead of a login.</summary>
    string? ApiKey = null,
    /// <summary>The controller's own id, for the vendors whose URLs carry one (Omada).</summary>
    string? ControllerId = null,
    /// <summary>The controller's site id, for the vendors whose URLs carry one (Omada).</summary>
    string? SiteId = null);
