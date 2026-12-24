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
/// The calls are written against the signatures 12.5.7 actually publishes, checked from the
/// package's own metadata rather than from memory:
///   Messenger.GetAsync(VersionCode, IPEndPoint, OctetString, IList&lt;Variable&gt;, CancellationToken)
///   Messenger.WalkAsync(VersionCode, IPEndPoint, OctetString, ObjectIdentifier, IList&lt;Variable&gt;,
///                       WalkMode, CancellationToken)
/// Neither takes a timeout, so the timeout is a cancellation: a token that cancels after
/// <c>timeoutMilliseconds</c>, which is the same thing to the caller and does not depend on an
/// overload that does not exist. The walk's fifth argument is the list the results are appended
/// to, not a repetition count.
/// </summary>
public sealed class SnmpWalker : ISnmpWalker
{
    private const int Port = 161;

    private readonly SnmpCredentials _credentials;
    private readonly int _timeoutMilliseconds;
    private readonly int _retries;

    public SnmpWalker(SnmpCredentials credentials, int timeoutMilliseconds = 1500, int retries = 2)
    {
        _credentials = credentials;
        _timeoutMilliseconds = timeoutMilliseconds;
        _retries = retries;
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

        return await WithRetriesAsync(
            async attemptToken =>
            {
                var result = await ReadAsync(
                    readToken => GetCoreAsync(endpoint, variables, readToken),
                    attemptToken);
                return result
                    .Where(variable => variable.Data.TypeCode != SnmpType.NoSuchObject &&
                                       variable.Data.TypeCode != SnmpType.NoSuchInstance &&
                                       variable.Data.TypeCode != SnmpType.EndOfMibView)
                    .Select(variable => new SnmpObject(variable.Id.ToString(), Value(variable)))
                    .ToList();
            },
            host,
            cancellationToken);
    }

    public async Task<IReadOnlyList<SnmpObject>> WalkAsync(
        string host,
        string rootOid,
        CancellationToken cancellationToken)
    {
        var endpoint = Endpoint(host);
        var root = new ObjectIdentifier(rootOid);

        return await WithRetriesAsync(
            async attemptToken =>
            {
                var result = await ReadAsync(
                    readToken => WalkCoreAsync(endpoint, root, readToken),
                    attemptToken);
                return result
                    .Where(variable => variable.Data.TypeCode != SnmpType.EndOfMibView)
                    .Select(variable => new SnmpObject(variable.Id.ToString(), Value(variable)))
                    .ToList();
            },
            host,
            cancellationToken);
    }

    /// <summary>
    /// One read with the timeout applied as cancellation, so a device that answers slowly is
    /// reported as quiet instead of holding the run open.
    /// </summary>
    private async Task<IList<Variable>> ReadAsync(
        Func<CancellationToken, Task<IList<Variable>>> read,
        CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(_timeoutMilliseconds);
        try
        {
            return await read(timeout.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new SnmpTimeoutException($"no answer within {_timeoutMilliseconds} ms");
        }
    }

    private Task<IList<Variable>> GetCoreAsync(
        IPEndPoint endpoint,
        IList<Variable> variables,
        CancellationToken cancellationToken) =>
        _credentials.Version.ToLowerInvariant() switch
        {
            "2c" => Messenger.GetAsync(
                VersionCode.V2,
                endpoint,
                new OctetString(_credentials.Community ?? string.Empty),
                variables,
                cancellationToken),
            "3" => Messenger.GetAsync(
                VersionCode.V3,
                endpoint,
                new OctetString(_credentials.UserName ?? string.Empty),
                new OctetString(_credentials.AuthPassword ?? string.Empty),
                new OctetString(_credentials.PrivacyPassword ?? string.Empty),
                AuthenticationProvider(),
                PrivacyProvider(),
                new OctetString(string.Empty),
                variables,
                cancellationToken),
            var version => throw new NotSupportedException($"SNMP version '{version}' is not supported."),
        };

    private Task<IList<Variable>> WalkCoreAsync(
        IPEndPoint endpoint,
        ObjectIdentifier root,
        CancellationToken cancellationToken)
    {
        // The walk appends into the list it is given, which is how this library reports the
        // whole subtree in one call.
        var collected = new List<Variable>();

        return _credentials.Version.ToLowerInvariant() switch
        {
            "2c" => Messenger.WalkAsync(
                VersionCode.V2,
                endpoint,
                new OctetString(_credentials.Community ?? string.Empty),
                root,
                collected,
                WalkMode.WithinSubtree,
                cancellationToken),
            "3" => Messenger.WalkAsync(
                VersionCode.V3,
                endpoint,
                new OctetString(_credentials.UserName ?? string.Empty),
                new OctetString(_credentials.AuthPassword ?? string.Empty),
                new OctetString(_credentials.PrivacyPassword ?? string.Empty),
                AuthenticationProvider(),
                PrivacyProvider(),
                new OctetString(string.Empty),
                root,
                collected,
                WalkMode.WithinSubtree,
                cancellationToken),
            var version => throw new NotSupportedException($"SNMP version '{version}' is not supported."),
        };
    }

    private IAuthenticationProvider AuthenticationProvider() =>
        _credentials.AuthPassword is null
            ? DefaultAuthenticationProvider.Instance
            : new SHA256AuthenticationProvider(new OctetString(_credentials.AuthPassword));

    private IPrivacyProvider PrivacyProvider() =>
        _credentials.PrivacyPassword is null
            ? DefaultPrivacyProvider.DefaultPair
            : new AESPrivacyProvider(
                new OctetString(_credentials.PrivacyPassword),
                new SHA256AuthenticationProvider(new OctetString(_credentials.AuthPassword ?? string.Empty)));

    /// <summary>
    /// Retries a read a fixed number of times, and turns the library's failures into the two
    /// findings the discovery run distinguishes: no answer, and credentials refused. Anything
    /// else is rethrown so it is not silently reported as "device is quiet".
    /// </summary>
    private async Task<IReadOnlyList<SnmpObject>> WithRetriesAsync(
        Func<CancellationToken, Task<IReadOnlyList<SnmpObject>>> read,
        string host,
        CancellationToken cancellationToken)
    {
        for (var attempt = 0; attempt <= _retries; attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                return await read(cancellationToken);
            }
            catch (SnmpTimeoutException exception)
            {
                if (attempt == _retries)
                {
                    throw new SnmpTimeoutException($"{host}: {exception.Message}");
                }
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
