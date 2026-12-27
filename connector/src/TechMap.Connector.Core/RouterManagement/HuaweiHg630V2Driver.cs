namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// Skeleton driver for the Huawei home gateway family (HG630 V2 and friends). The
/// registry row already carries vendor/model from discovery; the HTTP
/// fingerprinting (the web UI title "HG630 V2 Home Gateway") and the write
/// actions (reboot, wifi) arrive with the first canary tests.
/// </summary>
public sealed class HuaweiHg630V2Driver : IRouterDriver
{
    public string Id => "huawei-hg";

    public Task<RouterProbe> ProbeAsync(RouterTarget target, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(new RouterProbe(target.Vendor, target.Model, null, "registry", 0.5));
    }

    public Task<RouterCapabilities> GetCapabilitiesAsync(RouterSession session, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        // Skeleton: read-only info only.
        return Task.FromResult(RouterCapabilities.From(RouterCapability.InfoRead));
    }

    public Task<RouterInfo> GetInfoAsync(RouterSession session, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(new RouterInfo(session.Target.Vendor, session.Target.Model, null, null, "registry"));
    }

    public Task<RouterCommandResult> ExecuteAsync(RouterCommand command, RouterSession session, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (command.Action == RouterCommandAction.InfoGet)
        {
            return Task.FromResult(new RouterCommandResult(
                RouterCommandStatus.Succeeded,
                command.Action,
                command.DeviceKey,
                new RouterInfo(session.Target.Vendor, session.Target.Model, null, null, "registry"),
                null,
                null));
        }

        return Task.FromResult(new RouterCommandResult(
            RouterCommandStatus.Unsupported,
            command.Action,
            command.DeviceKey,
            null,
            null,
            $"driver '{Id}' does not support action '{command.Action}' yet"));
    }
}
