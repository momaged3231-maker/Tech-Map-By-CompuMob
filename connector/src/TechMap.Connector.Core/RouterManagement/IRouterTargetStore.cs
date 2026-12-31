namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// Where the connector keeps the routers it may talk to, and how it gets into them.
///
/// The credentials live here, on the machine inside the client's network, and nowhere else: a
/// queued order names the router by its device key and says what to change. That is the whole
/// reason this store exists on this side of the wire.
/// </summary>
public interface IRouterTargetStore
{
    /// <summary>The router with that device key, or null when this connector does not know it.</summary>
    RouterTarget? Find(string deviceKey);

    /// <summary>Every router this connector knows, for diagnostics.</summary>
    IReadOnlyList<RouterTarget> All();
}
