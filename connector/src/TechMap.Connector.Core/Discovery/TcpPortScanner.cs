using System.Net.Sockets;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// The port check: does anything accept a connection on these ports at this address.
///
/// A connect that succeeds is evidence something is listening; it says nothing about what that
/// something is, and this class is careful not to pretend otherwise. It connects, records, and
/// closes - nothing is sent to the device.
/// </summary>
public sealed class TcpPortScanner : IPortScanner
{
    public async Task<IReadOnlyList<int>> OpenAsync(
        string address,
        IReadOnlyList<int> ports,
        TimeSpan timeout,
        CancellationToken cancellationToken)
    {
        var checks = ports.Select(port => CheckAsync(address, port, timeout, cancellationToken)).ToArray();
        var results = await Task.WhenAll(checks);

        var open = new List<int>();
        for (var index = 0; index < ports.Count; index++)
        {
            if (results[index])
            {
                open.Add(ports[index]);
            }
        }

        return open;
    }

    private static async Task<bool> CheckAsync(string address, int port, TimeSpan timeout, CancellationToken cancellationToken)
    {
        using var client = new TcpClient();
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(timeout);
        try
        {
            await client.ConnectAsync(address, port, limit.Token);
            return true;
        }
        catch (OperationCanceledException)
        {
            return false;
        }
        catch (SocketException)
        {
            // Refused, unreachable, or a name that does not resolve: all of them are "not open".
            return false;
        }
    }
}
