namespace TechMap.Connector.Core.RouterManagement;

/// <summary>Every action a router command can ask a device to do.</summary>
public enum RouterCommandAction
{
    InfoGet,
    Reboot,
    WifiSet,
    WifiGet,
}

/// <summary>A management command waiting for (or running as) a driver.</summary>
public sealed record RouterCommand(
    RouterCommandAction Action,
    string DeviceKey,
    string IdempotencyKey,
    Dictionary<string, object?> Payload,
    DateTimeOffset RequestedAt);
