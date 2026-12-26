using System.Globalization;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>Everything the probes collected, before it is turned into devices.</summary>
public sealed record LadderAnswers
{
    /// <summary>WS-Discovery answers, each already parsed.</summary>
    public IReadOnlyList<WsDiscoveryDevice> WsDiscovery { get; init; } = Array.Empty<WsDiscoveryDevice>();

    /// <summary>SSDP answers with the address that sent them, and the description when one was read.</summary>
    public IReadOnlyList<(string Address, SsdpResponse Response)> Ssdp { get; init; } =
        Array.Empty<(string, SsdpResponse)>();

    /// <summary>mDNS services the network announced.</summary>
    public IReadOnlyList<MdnsService> Mdns { get; init; } = Array.Empty<MdnsService>();

    /// <summary>The ports that answered, by address.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<int>> OpenPorts { get; init; } =
        new Dictionary<string, IReadOnlyList<int>>();

    /// <summary>The page title each address served, when it served one.</summary>
    public IReadOnlyDictionary<string, string> Titles { get; init; } = new Dictionary<string, string>();

    /// <summary>
    /// The MAC the sweep found at each address, so a vendor can be read from the registry for a
    /// device that answered nothing else. Empty when no sweep ran or no MAC was seen.
    /// </summary>
    public IReadOnlyDictionary<string, string> MacsByAddress { get; init; } = new Dictionary<string, string>();

    /// <summary>
    /// True when the ladder stopped because it ran out of its time budget. The addresses it did
    /// not ask are a gap in the picture, and a gap that is not recorded reads as a complete scan.
    /// </summary>
    public bool CeilingReached { get; init; }

    /// <summary>How many addresses were left unasked when the ceiling was reached.</summary>
    public int AddressesNotAsked { get; init; }
}

/// <summary>
/// One device as the ladder found it, with every value still carrying the probe that produced it.
/// </summary>
public sealed record LadderDevice
{
    public required string Address { get; init; }

    /// <summary>The best name anyone gave: the device itself, then its description, then its page.</summary>
    public string? Name { get; init; }

    public string? Model { get; init; }

    public string? Manufacturer { get; init; }

    /// <summary>True when a printer port answered. Evidence, and the sentence says so.</summary>
    public bool LooksLikeAPrinter { get; init; }

    public IReadOnlyList<ObservedValue> Values { get; init; } = Array.Empty<ObservedValue>();

    /// <summary>The probes that contributed anything, in the order they are tried.</summary>
    public IReadOnlyList<DiscoveryMethod> FoundBy =>
        Values.Select(value => value.Method).Distinct().ToList();

    /// <summary>One sentence for a technician, including what is still not known.</summary>
    public string Sentence
    {
        get
        {
            var head = Name is not null
                ? $"{Name} at {Address}"
                : Model is not null
                    ? $"{Model} at {Address}, which published no name"
                    : $"Unnamed device at {Address}";

            var found = FoundBy.Count == 0
                ? string.Empty
                : $" Found by {string.Join(" and ", FoundBy.Select(MethodName))}.";

            var printer = LooksLikeAPrinter
                ? " A printer port answered; nothing on the device has confirmed it is a printer."
                : string.Empty;

            return head + "." + found + printer;
        }
    }

    private static string MethodName(DiscoveryMethod method) => method switch
    {
        DiscoveryMethod.WsDiscovery => "WS-Discovery",
        DiscoveryMethod.Onvif => "ONVIF",
        DiscoveryMethod.Ssdp => "SSDP",
        DiscoveryMethod.Mdns => "mDNS",
        DiscoveryMethod.PortProbe => "a port probe",
        DiscoveryMethod.ReverseDns => "reverse DNS",
        DiscoveryMethod.NetBios => "NetBIOS",
        DiscoveryMethod.HttpTitle => "its web page",
        DiscoveryMethod.MacOui => "its MAC prefix",
        DiscoveryMethod.Snmp => "SNMP",
        _ => "an unnamed method",
    };
}

/// <summary>
/// Turns what the probes answered into one device per address.
///
/// The merging is where a scan usually goes wrong: two probes describe the same box under
/// different names, and the tidy thing to do is pick one and forget the other. This keeps every
/// value with the probe that produced it, so the review screen can say "the model came from the
/// printer's own mDNS record" rather than presenting a pile of fields with no history.
///
/// An address that answered only a port probe is still a device, and it is still unnamed.
/// </summary>
public static class LadderMerge
{
    public static IReadOnlyList<LadderDevice> Merge(LadderAnswers answers)
    {
        var byAddress = new Dictionary<string, List<ObservedValue>>(StringComparer.OrdinalIgnoreCase);

        void Add(string? address, ObservedValue value)
        {
            if (string.IsNullOrWhiteSpace(address))
            {
                return;
            }

            // A discovery answer can carry a hostname (an mDNS SRV host like
            // "KM63FB82.local", for example). Devices here are keyed by IP: the server
            // stores the address in an inet column, and consent is expressed as CIDRs, so
            // a name is not an address this agent may report. Dropping it keeps one bad
            // answer from failing a whole observation batch.
            if (!System.Net.IPAddress.TryParse(address, out _))
            {
                return;
            }

            if (!byAddress.TryGetValue(address!, out var values))
            {
                values = new List<ObservedValue>();
                byAddress[address!] = values;
            }

            values.Add(value);
        }

        foreach (var device in answers.WsDiscovery)
        {
            var address = device.Addresses.Select(HostOf).FirstOrDefault(host => host is not null);
            if (device.Name is not null)
            {
                Add(address, Value("name", device.Name, EvidenceSource.Observed, DiscoveryMethod.WsDiscovery, "the name in its scopes"));
            }

            if (device.DeviceClass != WsDiscoveryClass.Unknown)
            {
                Add(address, Value("type", device.DeviceClass.ToString(), EvidenceSource.Observed, DiscoveryMethod.WsDiscovery, "the types it claimed"));
            }
        }

        foreach (var (address, response) in answers.Ssdp)
        {
            if (response.Description is { } description)
            {
                if (description.FriendlyName is not null)
                {
                    Add(address, Value("name", description.FriendlyName, EvidenceSource.Observed, DiscoveryMethod.Ssdp, "its UPnP description"));
                }

                if (description.Manufacturer is not null)
                {
                    Add(address, Value("manufacturer", description.Manufacturer, EvidenceSource.Observed, DiscoveryMethod.Ssdp, "its UPnP description"));
                }

                if (description.ModelName is not null)
                {
                    Add(address, Value("model", description.ModelName, EvidenceSource.Observed, DiscoveryMethod.Ssdp, "its UPnP description"));
                }

                if (SsdpType(description.DeviceType) is { } type)
                {
                    Add(address, Value("type", type, EvidenceSource.Observed, DiscoveryMethod.Ssdp, "its UPnP device type"));
                }
            }
        }

        foreach (var service in answers.Mdns)
        {
            var address = HostOf(service.Host);
            if (service.Model is not null)
            {
                Add(address, Value("model", service.Model, EvidenceSource.Observed, DiscoveryMethod.Mdns, $"{service.Service} TXT"));
            }

            Add(address, Value("name", service.Name, EvidenceSource.Observed, DiscoveryMethod.Mdns, $"{service.Service} instance"));

            if (IsPrintService(service.Service))
            {
                // It announced a print service. That is the device saying what it is, which is a
                // different claim from a port answering, and it is recorded as such.
                Add(address, Value("type", "Printer", EvidenceSource.Observed, DiscoveryMethod.Mdns, $"{service.Service} announced"));
            }
        }

        foreach (var (address, title) in answers.Titles)
        {
            Add(address, Value("name", title, EvidenceSource.Observed, DiscoveryMethod.HttpTitle, "the title of its page"));
        }

        foreach (var (address, ports) in answers.OpenPorts)
        {
            // The vendor comes from the registry through the MAC the sweep saw, and only when
            // there is one: an address with no MAC gets a port probe with no vendor on it, which
            // is the honest sentence rather than a blank where a maker would go.
            var vendor = answers.MacsByAddress.TryGetValue(address, out var mac) ? MacVendor.Lookup(mac) : null;
            var evidence = PortProbe.Inspect(ports, vendor);
            foreach (var value in evidence.Values)
            {
                Add(address, value);
            }
        }

        var devices = new List<LadderDevice>();
        foreach (var (address, values) in byAddress)
        {
            if (answers.MacsByAddress.TryGetValue(address, out var addressMac) &&
                !values.Any(value => value.Field == "vendor") &&
                MacVendor.Value(addressMac) is { } vendorValue)
            {
                // Even a device that answered nothing but a port has a maker in its MAC, and the
                // registry can say who that is without the device saying anything.
                values.Add(vendorValue);
            }

            devices.Add(new LadderDevice
            {
                Address = address,
                Name = BestName(values),
                Model = Best(values, "model"),
                Manufacturer = Best(values, "manufacturer"),
                LooksLikeAPrinter = values.Any(value => value.Field == "looks like a printer"),
                Values = values,
            });
        }

        return devices
            .OrderBy(device => SortKey(device.Address), StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>A device class UPnP declared about itself, when the description says one.</summary>
    private static string? SsdpType(string deviceType)
    {
        if (deviceType.Contains("printer", StringComparison.OrdinalIgnoreCase)) return "Printer";
        if (deviceType.Contains("InternetGatewayDevice", StringComparison.OrdinalIgnoreCase) ||
            deviceType.Contains("WANDevice", StringComparison.OrdinalIgnoreCase)) return "Router";
        if (deviceType.Contains("NetworkCamera", StringComparison.OrdinalIgnoreCase)) return "Camera";
        if (deviceType.Contains("NAS", StringComparison.OrdinalIgnoreCase)) return "NAS";
        if (deviceType.Contains("MediaServer", StringComparison.OrdinalIgnoreCase)) return "Media Server";
        return null;
    }

    /// <summary>The DNS-SD services that only a printer publishes.</summary>
    private static bool IsPrintService(string service) =>
        service.StartsWith("_ipp._tcp", StringComparison.OrdinalIgnoreCase) ||
        service.StartsWith("_ipps._tcp", StringComparison.OrdinalIgnoreCase) ||
        service.StartsWith("_printer._tcp", StringComparison.OrdinalIgnoreCase) ||
        service.StartsWith("_pdl-datastream._tcp", StringComparison.OrdinalIgnoreCase);

    private static ObservedValue Value(string field, string value, EvidenceSource source, DiscoveryMethod method, string detail) =>
        new() { Field = field, Value = value, Source = source, Method = method, Detail = detail };

    /// <summary>The name a person would use: the device's own first, then a description, then a title.</summary>
    private static string? BestName(IReadOnlyList<ObservedValue> values) =>
        Best(values, "name");

    private static string? Best(IReadOnlyList<ObservedValue> values, string field) =>
        values.FirstOrDefault(value => value.Field == field)?.Value;

    /// <summary>The host out of a URL or a hostname, so an answer can be filed against an address.</summary>
    internal static string? HostOf(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var text = value!.Trim();
        if (Uri.TryCreate(text, UriKind.Absolute, out var uri))
        {
            return uri.Host;
        }

        var withoutPort = text.Split(':')[0];
        return string.IsNullOrWhiteSpace(withoutPort) ? null : withoutPort;
    }

    /// <summary>Sorts an address numerically so .9 comes before .10, and a hostname after the addresses.</summary>
    private static string SortKey(string address) =>
        System.Net.IPAddress.TryParse(address, out var ip)
            ? string.Join('.', ip.GetAddressBytes().Select(b => b.ToString("D3", CultureInfo.InvariantCulture)))
            : "~" + address;
}
