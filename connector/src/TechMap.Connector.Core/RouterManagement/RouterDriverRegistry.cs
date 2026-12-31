using System.Collections.Generic;
using System.Linq;

namespace TechMap.Connector.Core.RouterManagement;

/// <summary>Drivers by id, with the known families pre-registered.</summary>
public static class RouterDriverRegistry
{
    private static readonly Dictionary<string, IRouterDriver> _drivers = new(StringComparer.OrdinalIgnoreCase);

    static RouterDriverRegistry()
    {
        Register(new HuaweiHg630V2Driver());
        Register(new MikrotikRouterDriver());
        Register(new UnifiRouterDriver());
        Register(new OmadaRouterDriver());
    }

    public static void Register(IRouterDriver driver)
    {
        _drivers[driver.Id] = driver;
    }

    public static IRouterDriver? Get(string driverId)
    {
        return string.IsNullOrWhiteSpace(driverId) ? null : _drivers.TryGetValue(driverId, out var driver) ? driver : null;
    }

    public static IReadOnlyList<string> KnownDriverIds => _drivers.Keys.ToList();
}
