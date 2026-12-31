namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// The capability flags a driver may claim. A driver never claims a capability it
/// cannot do: the command executor checks the driver's flags before calling it,
/// and the API checks the same flags stored in the router_managed_devices row.
/// </summary>
[Flags]
public enum RouterCapability
{
    None = 0,
    InfoRead = 1 << 0,
    Reboot = 1 << 1,
    WifiRead = 1 << 2,
    WifiWrite = 1 << 3,

    /// <summary>Renaming a device the router knows, such as a DHCP lease's comment.</summary>
    DeviceRename = 1 << 4,
}

/// <summary>The capability set of a driver or of a stored device row.</summary>
public sealed class RouterCapabilities
{
    private readonly RouterCapability _flags;

    private RouterCapabilities(RouterCapability flags)
    {
        _flags = flags;
    }

    public static RouterCapabilities None => new(RouterCapability.None);

    public static RouterCapabilities From(params RouterCapability[] flags)
    {
        var value = RouterCapability.None;
        foreach (var flag in flags)
        {
            value |= flag;
        }

        return new RouterCapabilities(value);
    }

    public bool Supports(RouterCapability capability) => (_flags & capability) != 0;
}
