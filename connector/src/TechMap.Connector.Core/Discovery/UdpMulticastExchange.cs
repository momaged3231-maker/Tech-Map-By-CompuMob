using System.Net;
using System.Net.Sockets;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// The UDP side of the ladder: one request out to a multicast group, and whatever answers
/// collected until the window closes.
///
/// Two properties matter here. The receive window is bounded, so a probe cannot hang a scan on a
/// device that never answers; and a socket error ends the collection rather than the run, because
/// one unfriendly stack should not cost a technician the rest of the network.
/// </summary>
public sealed class UdpMulticastExchange : IMulticastExchange
{
    private static readonly IPAddress Group = IPAddress.Parse("239.255.255.250");

    public async Task<IReadOnlyList<MulticastAnswer>> ExchangeAsync(
        int port,
        byte[] request,
        TimeSpan window,
        CancellationToken cancellationToken)
    {
        var answers = new List<MulticastAnswer>();
        using var client = new UdpClient(AddressFamily.InterNetwork);
        try
        {
            client.Client.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
            client.Client.Bind(new IPEndPoint(IPAddress.Any, 0));
            await client.SendAsync(request, new IPEndPoint(Group, port), cancellationToken);
        }
        catch (SocketException)
        {
            // No route to the group from this machine: nothing answered, and that is the answer.
            return answers;
        }

        var deadline = DateTime.UtcNow + window;
        while (!cancellationToken.IsCancellationRequested)
        {
            var remaining = deadline - DateTime.UtcNow;
            if (remaining <= TimeSpan.Zero)
            {
                break;
            }

            using var wait = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            wait.CancelAfter(remaining);
            try
            {
                var received = await client.ReceiveAsync(wait.Token);
                answers.Add(new MulticastAnswer(received.RemoteEndPoint.Address.ToString(), received.Buffer));
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (SocketException)
            {
                break;
            }
            catch (ObjectDisposedException)
            {
                break;
            }
        }

        return answers;
    }
}
