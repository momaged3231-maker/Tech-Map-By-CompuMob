using System.Net;
using Lextm.SharpSnmpLib;
using Lextm.SharpSnmpLib.Messaging;
using Lextm.SharpSnmpLib.Security;
using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Snmp;

/// <summary>
/// SNMP reads, against SharpSnmpLib.
///
/// Only the reading side of the library is used: Get and Walk. There is no Set call in this
/// file and none is reachable through <see cref="ISnmpWalker"/>, which is what makes the
/// "read-only" promise checkable rather than aspirational.
///
/// Not compiled yet: this project was written where no .NET SDK exists. It is the first thing
/// the connector CI job builds, and the first build is expected to find small signature
/// mistakes in the library calls - that is why the file is small and does nothing clever.
/// </summary>
public sealed class SnmpWalker : ISnmpWalker
{
    private const int Port = 161;

    private readonly SnmpCredentials _credentials;
    private readonly int _timeoutMilliseconds;
    private readonly int _retries;
    private readonly int _maxRepetitions;

    public SnmpWalker(SnmpCredentials credentials, int timeoutMilliseconds = 1500, int retries = 2, int maxRepetitions = 10)
    {
        _credentials = credentials;
        _timeoutMilliseconds = timeoutMilliseconds;
        _retries = retries;
        _maxRepetitions = maxRepetitions;
    }

    public async Task<IReadOnlyList<SnmpObject>> GetAsync(
        string host,
        IReadOnlyList<string> oids,
        CancellationToken cancellationToken)
    {
        if (oids.Count == 0)
        {
            return Array.Empty<SnmpObject>();
        }

        var endpoint = Endpoint(host);
        var variables = oids.Select(oid => new Variable(new ObjectIdentifier(oid))).ToList();

        return await WithRetriesAsync(async () =>
        {
            var result = await GetCoreAsync(endpoint, variables, cancellationToken);
            return result
                .Where(variable => variable.Data.TypeCode != SnmpType.NoSuchObject && variable.Data.TypeCode != SnmpType.NoSuchInstance)
                .Select(variable => new SnmpObject(variable.Id.ToString(), Value(variable)))
                .ToList();
        }, host, cancellationToken);
    }

    public async Task<IReadOnlyList<SnmpObject>> WalkAsync(
        string host,
        string rootOid,
        CancellationToken cancellationToken)
    {
        var endpoint = Endpoint(host);
        var root = new ObjectIdentifier(rootOid);

        return await WithRetriesAsync(async () =>
        {
            var result = await WalkCoreAsync(endpoint, root, cancellationToken);
            return result
                .Where(variable => variable.Data.TypeCode != SnmpType.EndOfMibView)
                .Select(variable => new SnmpObject(variable.Id.ToString(), Value(variable)))
                .ToList();
        }, host, cancellationToken);
    }

    private Task<IList<Variable>> GetCoreAsync(
        IPEndPoint endpoint,
        List<Variable> variables,
        CancellationToken cancellationToken) =>
        _credentials.Version.ToLowerInvariant() switch
        {
            "2c" => Messenger.GetAsync(
                VersionCode.V2,
                endpoint,
                new OctetString(_credentials.Community ?? string.Empty),
                variables,
                _timeoutMilliseconds,
                cancellationToken),
            "3" => Messenger.GetAsync(
                VersionCode.V3,
                endpoint,
                new OctetString(_credentials.UserName ?? string.Empty),
                new OctetString(_credentials.AuthPassword ?? string.Empty),
                new OctetString(_credentials.PrivacyPassword ?? string.Empty),
                AuthenticationProvider(),
                PrivacyProvider(),
                new OctetString(""),
                variables,
                _timeoutMilliseconds,
                cancellationToken),
            var version => throw new NotSupportedException($"SNMP version '{version}' is not supported."),
        };

    private Task<IList<Variable>> WalkCoreAsync(
        IPEndPoint endpoint,
        ObjectIdentifier root,
        CancellationToken cancellationToken) =>
        _credentials.Version.ToLowerInvariant() switch
        {
            "2c" => Messenger.WalkAsync(
                VersionCode.V2,
                endpoint,
                new OctetString(_credentials.Community ?? string.Empty),
                root,
                ObjectIdentifier.Epsilon,
                WalkMode.WithinSubtree,
                _maxRepetitions,
                _timeoutMilliseconds,
                cancellationToken),
            "3" => Messenger.WalkAsync(
                VersionCode.V3,
                endpoint,
                new OctetString(_credentials.UserName ?? string.Empty),
                new OctetString(_credentials.AuthPassword ?? string.Empty),
                new OctetString(_credentials.PrivacyPassword ?? string.Empty),
                AuthenticationProvider(),
                PrivacyProvider(),
                new OctetString(""),
                root,
                ObjectIdentifier.Epsilon,
                WalkMode.WithinSubtree,
                _maxRepetitions,
                _timeoutMilliseconds,
                cancellationToken),
            var version => throw new NotSupportedException($"SNMP version '{version}' is not supported."),
        };

    private IAuthenticationProvider AuthenticationProvider() =>
        _credentials.AuthPassword is null
            ? DefaultAuthenticationProvider.Instance
            : new SHA256AuthenticationProvider(new OctetString(_credentials.AuthPassword));

    private IPrivacyProvider PrivacyProvider() =>
        _credentials.PrivacyPassword is null
            ? DefaultPrivacyProvider.DefaultPair
            : new AESPrivacyProvider(new OctetString(_credentials.PrivacyPassword), new SHA256AuthenticationProvider(new OctetString(_credentials.AuthPassword ?? string.Empty)));

    /// <summary>
    /// Retries a read a fixed number of times, and turns the library's failures into the two
    /// findings the discovery run distinguishes: no answer, and credentials refused. Anything
    /// else is rethrown so it is not silently reported as "device is quiet".
    /// </summary>
    private async Task<IReadOnlyList<SnmpObject>> WithRetriesAsync(
        Func<Task<IReadOnlyList<SnmpObject>>> read,
        string host,
        CancellationToken cancellationToken)
    {
        for (var attempt = 0; attempt <= _retries; attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                return await read();
            }
            catch (SharpSnmpException exception) when (IsTimeout(exception))
            {
                if (attempt == _retries)
                {
                    throw new SnmpTimeoutException($"{host} did not answer SNMP within {_timeoutMilliseconds} ms");
                }
            }
            catch (SharpSnmpException exception) when (IsAuthentication(exception))
            {
                throw new SnmpAuthenticationException($"{host} refused the SNMP credentials: {exception.Message}");
            }
        }

        throw new SnmpTimeoutException($"{host} did not answer SNMP within {_timeoutMilliseconds} ms");
    }

    private static bool IsTimeout(SharpSnmpException exception) =>
        exception.Message.Contains("timeout", StringComparison.OrdinalIgnoreCase) ||
        exception.Message.Contains("timed out", StringComparison.OrdinalIgnoreCase);

    private static bool IsAuthentication(SharpSnmpException exception) =>
        exception.Message.Contains("authentication", StringComparison.OrdinalIgnoreCase) ||
        exception.Message.Contains("authorization", StringComparison.OrdinalIgnoreCase) ||
        exception.Message.Contains("unknown user", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// The value as text. Numbers, addresses and identifiers read correctly this way; a value
    /// that is binary rather than text is a known gap, and the place to fix it is here once a
    /// real device shows which encoding it used.
    /// </summary>
    private static string Value(Variable variable) => variable.Data.ToString() ?? string.Empty;

    private static IPEndPoint Endpoint(string host) =>
        IPAddress.TryParse(host, out var address)
            ? new IPEndPoint(address, Port)
            : new IPEndPoint(Dns.GetHostAddresses(host).First(), Port);
}
