using System.Text;

namespace TechMap.Connector.Core.Discovery;

/// <summary>One datagram that came back, with the address that sent it.</summary>
public sealed record MulticastAnswer(string Address, byte[] Payload);

/// <summary>
/// A bounded ask on one UDP port: send a request, collect what comes back until the window
/// closes. The window is a parameter rather than a constant so a caller can tell a quiet
/// network from a slow one.
/// </summary>
public interface IMulticastExchange
{
    Task<IReadOnlyList<MulticastAnswer>> ExchangeAsync(
        int port,
        byte[] request,
        TimeSpan window,
        CancellationToken cancellationToken);
}

/// <summary>Reading a page or a description document. Nothing here writes.</summary>
public interface IHttpReader
{
    Task<string?> GetAsync(string url, CancellationToken cancellationToken);
}

/// <summary>Which of these ports answer at this address.</summary>
public interface IPortScanner
{
    Task<IReadOnlyList<int>> OpenAsync(
        string address,
        IReadOnlyList<int> ports,
        TimeSpan timeout,
        CancellationToken cancellationToken);
}

/// <summary>
/// Runs the probes and hands back what they answered, parsed and attributed.
///
/// The transports are interfaces so this can be tested without a network, and so the code that
/// owns the sockets is a small, reviewable piece of its own rather than a corner of a scan.
/// Everything here is a read: nothing is written to any device.
/// </summary>
public sealed class LadderProbes
{
    /// <summary>How long to listen for answers. mDNS and SSDP both spread replies over seconds.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromSeconds(3);

    /// <summary>
    /// How long the whole ladder may take before it stops asking.
    ///
    /// The scan has a schedule and a heartbeat; a ladder that keeps a run open while it asks
    /// four hundred addresses for a page title would make a working connector look dead. This is
    /// the ceiling, and hitting it is recorded on the run rather than passed off as a complete
    /// scan.
    /// </summary>
    public static readonly TimeSpan DefaultCeiling = TimeSpan.FromSeconds(90);

    private readonly IMulticastExchange _multicast;
    private readonly IHttpReader _http;
    private readonly IPortScanner _ports;
    private readonly INameResolver? _names;
    private readonly TimeSpan _ceiling;

    public LadderProbes(
        IMulticastExchange multicast,
        IHttpReader http,
        IPortScanner ports,
        TimeSpan? ceiling = null,
        INameResolver? names = null)
    {
        _multicast = multicast;
        _http = http;
        _ports = ports;
        _ceiling = ceiling ?? DefaultCeiling;
        _names = names;
    }

    public async Task<LadderAnswers> CollectAsync(
        IReadOnlyList<string> addresses,
        CancellationToken cancellationToken)
    {
        var ws = await AskForWsDiscoveryAsync(cancellationToken);
        var (ssdp, named) = await AskForSsdpAsync(cancellationToken);
        var mdns = await AskForMdnsAsync(cancellationToken);

        var openPorts = new Dictionary<string, IReadOnlyList<int>>(StringComparer.OrdinalIgnoreCase);
        var titles = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var started = DateTime.UtcNow;
        var ceilingReached = false;
        var notAsked = 0;

        foreach (var address in addresses)
        {
            cancellationToken.ThrowIfCancellationRequested();

            if (DateTime.UtcNow - started >= _ceiling)
            {
                // Out of time. Stop asking rather than hold the run open, and count what is left
                // so the run can say the picture is partial.
                ceilingReached = true;
                notAsked = addresses.Count - addresses.ToList().IndexOf(address);
                break;
            }

            var open = await _ports.OpenAsync(
                address,
                PortProbe.PrinterPorts,
                TimeSpan.FromMilliseconds(400),
                cancellationToken);
            if (open.Count > 0)
            {
                openPorts[address] = open;
            }

            if (named.Contains(address))
            {
                // It already told us what it is called; a page title would be a worse name.
                continue;
            }

            var page = await _http.GetAsync($"http://{address}/", cancellationToken);
            var title = HttpTitle.Extract(page);
            if (title is not null)
            {
                titles[address] = title;
                continue;
            }

            if (_names is null)
            {
                continue;
            }

            // Last: the names that need no protocol at all. NetBIOS first, because a Windows
            // machine publishes its own name there; then reverse DNS, which is a name somebody
            // configured rather than one the device chose.
            var netbios = await _names.NetBiosAsync(address, cancellationToken);
            var name = netbios ?? await _names.ReverseDnsAsync(address, cancellationToken);
            if (!string.IsNullOrWhiteSpace(name))
            {
                titles[address] = name!;
            }
        }

        return new LadderAnswers
        {
            WsDiscovery = ws,
            Ssdp = ssdp,
            Mdns = mdns,
            OpenPorts = openPorts,
            Titles = titles,
            CeilingReached = ceilingReached,
            AddressesNotAsked = notAsked,
        };
    }

    private async Task<IReadOnlyList<WsDiscoveryDevice>> AskForWsDiscoveryAsync(CancellationToken cancellationToken)
    {
        var probe = Encoding.UTF8.GetBytes(WsDiscovery.BuildProbe(Guid.NewGuid()));
        var answers = await _multicast.ExchangeAsync(3702, probe, Window, cancellationToken);

        var devices = new List<WsDiscoveryDevice>();
        foreach (var answer in answers)
        {
            devices.AddRange(WsDiscovery.ParseProbeMatches(Encoding.UTF8.GetString(answer.Payload)));
        }

        return devices;
    }

    private async Task<(IReadOnlyList<(string Address, SsdpResponse Response)> Answers, HashSet<string> Named)> AskForSsdpAsync(
        CancellationToken cancellationToken)
    {
        var search = Encoding.UTF8.GetBytes(Ssdp.BuildSearch("ssdp:all", 2));
        var answers = await _multicast.ExchangeAsync(1900, search, Window, cancellationToken);

        var described = new Dictionary<string, SsdpDeviceDescription?>(StringComparer.OrdinalIgnoreCase);
        var byAddress = new Dictionary<string, SsdpResponse>(StringComparer.OrdinalIgnoreCase);

        foreach (var answer in answers)
        {
            var parsed = Ssdp.Parse(Encoding.UTF8.GetString(answer.Payload));
            if (parsed is null || parsed.IsNotification)
            {
                // A NOTIFY is a device talking to itself; it was not asked and is not an answer.
                continue;
            }

            if (byAddress.ContainsKey(answer.Address))
            {
                // ssdp:all gets one answer per service type. The first is enough.
                continue;
            }

            var response = parsed;
            if (parsed.Location is not null)
            {
                if (!described.TryGetValue(parsed.Location, out var description))
                {
                    var body = await _http.GetAsync(parsed.Location, cancellationToken);
                    description = body is null ? null : Ssdp.ParseDescription(body);
                    described[parsed.Location] = description;
                }

                response = parsed with { Description = description };
            }

            byAddress[answer.Address] = response;
        }

        var named = byAddress
            .Where(pair => pair.Value.Description?.FriendlyName is not null)
            .Select(pair => pair.Key)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var list = byAddress
            .OrderBy(pair => pair.Key, StringComparer.OrdinalIgnoreCase)
            .Select(pair => (pair.Key, pair.Value))
            .ToList();

        return (list, named);
    }

    private async Task<IReadOnlyList<MdnsService>> AskForMdnsAsync(CancellationToken cancellationToken)
    {
        var query = Mdns.BuildQuery(Mdns.PrinterServices);
        var answers = await _multicast.ExchangeAsync(5353, query, Window, cancellationToken);

        var services = new List<MdnsService>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var answer in answers)
        {
            foreach (var service in Mdns.Services(Mdns.Parse(answer.Payload)))
            {
                if (seen.Add(service.InstanceName))
                {
                    services.Add(service);
                }
            }
        }

        return services;
    }
}
