namespace TechMap.Connector.Core.RouterManagement;

/// <summary>Everything a driver can do. Implement this per vendor family; the
/// registry maps a stored driver id to one.</summary>
public interface IRouterDriver
{
    /// <summary>The stable id the registry and the stored row use.</summary>
    string Id { get; }

    /// <summary>Identify the device from the target, without changing it.</summary>
    Task<RouterProbe> ProbeAsync(RouterTarget target, CancellationToken cancellationToken = default);

    /// <summary>The capability set of this driver.</summary>
    Task<RouterCapabilities> GetCapabilitiesAsync(RouterSession session, CancellationToken cancellationToken = default);

    /// <summary>Read information the driver can produce.</summary>
    Task<RouterInfo> GetInfoAsync(RouterSession session, CancellationToken cancellationToken = default);

    /// <summary>Run one command. The executor has already checked the capability.</summary>
    Task<RouterCommandResult> ExecuteAsync(RouterCommand command, RouterSession session, CancellationToken cancellationToken = default);
}
