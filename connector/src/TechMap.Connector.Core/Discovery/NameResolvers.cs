using System.Net;
using System.Net.Sockets;
using System.Text;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// The two names a device may answer to without speaking any discovery protocol: its reverse DNS
/// name, and the NetBIOS name a Windows machine publishes.
///
/// Both are weak and both are honest. A PTR record is a name somebody configured; a NetBIOS name
/// is a name a machine chose. Neither is a model, and neither is guessed from the other.
/// </summary>
public interface INameResolver
{
    Task<string?> ReverseDnsAsync(string address, CancellationToken cancellationToken);

    Task<string?> NetBiosAsync(string address, CancellationToken cancellationToken);
}

/// <summary>
/// The NetBIOS name query, on UDP 137: one wildcard NBSTAT packet out, and the names the machine
/// lists back. Read-only, and bounded like the other probes.
/// </summary>
public static class NetBiosQuery
{
    /// <summary>The NBSTAT query for the wildcard name.</summary>
    public static byte[] BuildQuery()
    {
        // Transaction id 0x8228, flags 0x0000, one question, and the encoded wildcard "*".
        var query = new List<byte> { 0x82, 0x28, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 };
        query.AddRange(new byte[] { 0x20, 0x43, 0x4B, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
                                    0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
                                    0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x00 });
        query.AddRange(new byte[] { 0x00, 0x21, 0x00, 0x01 }); // NBSTAT, IN
        return query.ToArray();
    }

    /// <summary>
    /// The first name in an NBSTAT answer, which is the machine's own name, or null when the
    /// packet is not one.
    /// </summary>
    public static string? ParseName(byte[] answer)
    {
        if (answer is null || answer.Length < 57)
        {
            return null;
        }

        // The name count is the byte before the first name entry; each entry is 18 bytes, and the
        // name itself is the first 15 of them, space padded.
        var count = answer[56];
        if (count == 0 || answer.Length < 57 + 18)
        {
            return null;
        }

        var name = Encoding.ASCII.GetString(answer, 57, 15).Trim();
        if (name.Length == 0)
        {
            return null;
        }

        // The last byte of the entry is the name's suffix: 0x00 is the workstation, 0x20 the
        // server service. Anything else is a group or a service, not the machine's name.
        var suffix = answer[57 + 15];
        return suffix is 0x00 or 0x20 ? name : null;
    }
}

/// <summary>
/// Reverse DNS and NetBIOS over the real network, bounded and failure-tolerant: a name that does
/// not resolve is not an error, it is a device with no name.
/// </summary>
public sealed class NameResolvers : INameResolver
{
    private static readonly TimeSpan Timeout = TimeSpan.FromMilliseconds(700);

    public async Task<string?> ReverseDnsAsync(string address, CancellationToken cancellationToken)
    {
        try
        {
            var entry = await Dns.GetHostEntryAsync(address, cancellationToken);
            var name = entry.HostName?.Trim();
            return string.IsNullOrWhiteSpace(name) ? null : name;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            // No PTR record, or a resolver that will not answer. Either way: no name.
            return null;
        }
    }

    public async Task<string?> NetBiosAsync(string address, CancellationToken cancellationToken)
    {
        if (!IPAddress.TryParse(address, out var ip))
        {
            return null;
        }

        using var client = new UdpClient();
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(Timeout);
        try
        {
            await client.SendAsync(NetBiosQuery.BuildQuery(), new IPEndPoint(ip, 137), limit.Token);
            var answer = await client.ReceiveAsync(limit.Token);
            return NetBiosQuery.ParseName(answer.Buffer);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // The 700ms limit expired with no answer. That is a quiet address, not a shutdown:
            // letting it escape made ConnectorWorker break out of its loop as if the service
            // were stopping, leaving the agent "Running" but never scanning again.
            return null;
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return null;
        }
    }

    /// <summary>The name as a value that says which resolver gave it.</summary>
    public static ObservedValue? Value(string? name, DiscoveryMethod method) =>
        string.IsNullOrWhiteSpace(name)
            ? null
            : new ObservedValue
            {
                Field = "name",
                Value = name!.Trim(),
                Source = EvidenceSource.Observed,
                Method = method,
                Detail = method == DiscoveryMethod.NetBios ? "its NetBIOS name" : "its reverse DNS name",
            };
}
