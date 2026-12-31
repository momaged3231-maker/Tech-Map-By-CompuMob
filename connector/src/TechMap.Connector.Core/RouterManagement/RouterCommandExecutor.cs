namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// Runs a command against the driver the stored row names, after checking the
/// driver's capability for that action.
/// </summary>
public sealed class RouterCommandExecutor
{
    public async Task<RouterCommandResult> ExecuteAsync(
        RouterCommand command,
        Func<string, RouterTarget?> findTarget,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        var target = findTarget(command.DeviceKey);
        if (target is null)
        {
            return new RouterCommandResult(
                RouterCommandStatus.NotFound,
                command.Action,
                command.DeviceKey,
                null,
                "device not found",
                null);
        }

        var driver = RouterDriverRegistry.Get(target.DriverId)
            ?? throw new InvalidOperationException($"no driver registered for '{target.DriverId}'");

        // One session for the capability check and the command itself.
        var session = new RouterSession(target, new HttpClient());

        var required = RequiredCapability(command.Action);
        if (required.HasValue)
        {
            var capabilities = await driver.GetCapabilitiesAsync(session, cancellationToken);
            if (!capabilities.Supports(required.Value))
            {
                return new RouterCommandResult(
                    RouterCommandStatus.Unsupported,
                    command.Action,
                    command.DeviceKey,
                    null,
                    null,
                    $"driver '{driver.Id}' does not support this action");
            }
        }

        return await driver.ExecuteAsync(command, session, cancellationToken);
    }

    private static RouterCapability? RequiredCapability(RouterCommandAction action) => action switch
    {
        RouterCommandAction.InfoGet => RouterCapability.InfoRead,
        RouterCommandAction.Reboot => RouterCapability.Reboot,
        RouterCommandAction.WifiSet => RouterCapability.WifiWrite,
        RouterCommandAction.WifiGet => RouterCapability.WifiRead,
        RouterCommandAction.DeviceRename => RouterCapability.DeviceRename,
        _ => null,
    };
}
