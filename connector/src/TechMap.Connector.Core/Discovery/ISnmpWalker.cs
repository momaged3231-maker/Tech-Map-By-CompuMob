namespace TechMap.Connector.Core.Discovery;

/// <summary>One SNMP object read from a device.</summary>
public sealed record SnmpObject(string Oid, string Value);

/// <summary>
/// Reading a device, and nothing else.
///
/// There is no Set method here on purpose. "The connector never changes a device" is a
/// property of this interface, not a promise in a document: an adapter that wanted to
/// write would have to add a method to the type the whole discovery path is written
/// against, which is a change somebody has to review.
/// </summary>
public interface ISnmpWalker
{
    /// <summary>Reads specific objects. Missing objects are omitted, not invented.</summary>
    Task<IReadOnlyList<SnmpObject>> GetAsync(
        string host,
        IReadOnlyList<string> oids,
        CancellationToken cancellationToken);

    /// <summary>Reads every object under a subtree.</summary>
    Task<IReadOnlyList<SnmpObject>> WalkAsync(
        string host,
        string rootOid,
        CancellationToken cancellationToken);
}

/// <summary>Credentials for one device. They never leave the machine that holds them.</summary>
public sealed record SnmpCredentials
{
    public required string Version { get; init; }

    public string? Community { get; init; }

    public string? UserName { get; init; }

    public string? AuthPassword { get; init; }

    public string? PrivacyPassword { get; init; }

    /// <summary>
    /// No secret in a log line. A community string in a log file is a community string in
    /// every backup of that file.
    /// </summary>
    public override string ToString() => $"SNMP {Version}";
}

public interface ISnmpWalkerFactory
{
    ISnmpWalker Create(SnmpCredentials credentials);
}
