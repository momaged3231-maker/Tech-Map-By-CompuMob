using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Snmp;

/// <summary>
/// Builds a walker for one run's credentials, with the timeouts and retry count the
/// specification fixes: 1.5 s per read, two retries, then the device is reported as quiet.
/// </summary>
public sealed class SnmpWalkerFactory : ISnmpWalkerFactory
{
    public ISnmpWalker Create(SnmpCredentials credentials) => new SnmpWalker(credentials);
}
