using System.Globalization;
using System.Xml.Linq;

namespace TechMap.Connector.Core.Discovery;

/// <summary>What a WS-Discovery answer said, before anything is decided about the device.</summary>
public sealed record WsDiscoveryDevice
{
    /// <summary>The endpoint reference the device uses for itself.</summary>
    public required string EndpointReference { get; init; }

    /// <summary>Where to reach it, as it gave the addresses. Empty when it gave none.</summary>
    public IReadOnlyList<string> Addresses { get; init; } = Array.Empty<string>();

    /// <summary>The types it claimed, verbatim: "wprt:PrintDeviceType dn:Device".</summary>
    public IReadOnlyList<string> Types { get; init; } = Array.Empty<string>();

    public IReadOnlyList<string> Scopes { get; init; } = Array.Empty<string>();

    /// <summary>What the types say it is, which is a reading of its own claim and nothing more.</summary>
    public WsDiscoveryClass DeviceClass { get; init; } = WsDiscoveryClass.Unknown;

    /// <summary>The name the device gives itself in its scopes, when it gives one.</summary>
    public string? Name { get; init; }
}

/// <summary>
/// A coarse reading of a device's own type list.
///
/// It is deliberately coarse. A printer that says it is a printer is a printer; a device that
/// says nothing recognisable stays Unknown and is not guessed at from the ports it happens to
/// answer on.
/// </summary>
public enum WsDiscoveryClass
{
    Unknown = 0,
    Printer = 1,
    Camera = 2,
    Computer = 3,
}

/// <summary>
/// WS-Discovery: the SOAP probe Windows machines, scanners and most network printers answer.
///
/// It shares UDP 3702 with ONVIF, so this parser only ever reads the WS-Discovery body and
/// classifies from the types the device claims. An ONVIF camera answering here is classified as
/// a camera and left to the ONVIF probe for its details, which is the only place those details
/// are known to be right.
/// </summary>
public static class WsDiscovery
{
    private static readonly XNamespace Soap = "http://www.w3.org/2003/05/soap-envelope";
    private static readonly XNamespace Wsa = "http://schemas.xmlsoap.org/ws/2004/08/addressing";
    private static readonly XNamespace Wsd = "http://schemas.xmlsoap.org/ws/2005/04/discovery";

    /// <summary>The probe to send. The message id is the caller's so a reply can be matched to it.</summary>
    public static string BuildProbe(Guid messageId) =>
        string.Create(CultureInfo.InvariantCulture, $"""
            <?xml version="1.0" encoding="utf-8"?>
            <soap:Envelope xmlns:soap="{Soap}" xmlns:wsa="{Wsa}" xmlns:wsd="{Wsd}">
              <soap:Header>
                <wsa:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</wsa:To>
                <wsa:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</wsa:Action>
                <wsa:MessageID>urn:uuid:{messageId:D}</wsa:MessageID>
              </soap:Header>
              <soap:Body>
                <wsd:Probe />
              </soap:Body>
            </soap:Envelope>
            """);

    /// <summary>
    /// Reads a ProbeMatches answer. Anything that is not one is null rather than an exception:
    /// a stray datagram on the port is not a device, and a scan does not stop for it.
    /// </summary>
    public static IReadOnlyList<WsDiscoveryDevice> ParseProbeMatches(string xml)
    {
        XDocument document;
        try
        {
            document = XDocument.Parse(xml);
        }
        catch (System.Xml.XmlException)
        {
            return Array.Empty<WsDiscoveryDevice>();
        }

        var matches = document.Descendants(Wsd + "ProbeMatch");
        var devices = new List<WsDiscoveryDevice>();
        foreach (var match in matches)
        {
            var reference = (string?)match.Element(Wsa + "EndpointReference")?.Element(Wsa + "Address");
            if (string.IsNullOrWhiteSpace(reference))
            {
                // Without an endpoint reference there is nothing to correlate a later answer to.
                continue;
            }

            var types = Split((string?)match.Element(Wsd + "Types"));
            var scopes = Split((string?)match.Element(Wsd + "Scopes"));
            var addresses = Split((string?)match.Element(Wsd + "XAddrs"));

            devices.Add(new WsDiscoveryDevice
            {
                EndpointReference = reference!,
                Addresses = addresses,
                Types = types,
                Scopes = scopes,
                DeviceClass = Classify(types),
                Name = NameFrom(scopes),
            });
        }

        return devices;
    }

    private static List<string> Split(string? value) =>
        string.IsNullOrWhiteSpace(value)
            ? new List<string>()
            : value.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();

    private static WsDiscoveryClass Classify(IReadOnlyList<string> types)
    {
        foreach (var type in types)
        {
            var name = type.Contains(':') ? type[(type.IndexOf(':') + 1)..] : type;
            if (name.Equals("PrintDeviceType", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("PrintBasic", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("PrintServiceType", StringComparison.OrdinalIgnoreCase))
            {
                return WsDiscoveryClass.Printer;
            }

            if (name.Equals("NetworkVideoTransmitter", StringComparison.OrdinalIgnoreCase) ||
                name.Equals("NetworkVideoDisplay", StringComparison.OrdinalIgnoreCase))
            {
                return WsDiscoveryClass.Camera;
            }

            if (name.Equals("Computer", StringComparison.OrdinalIgnoreCase))
            {
                return WsDiscoveryClass.Computer;
            }
        }

        return WsDiscoveryClass.Unknown;
    }

    /// <summary>
    /// The device's own name from its scopes, when it publishes one. Scopes are URIs, and the
    /// name usually rides in one of them as a plain word; anything that looks like a URI path is
    /// left alone rather than dressed up as a name.
    /// </summary>
    private static string? NameFrom(IReadOnlyList<string> scopes)
    {
        foreach (var scope in scopes)
        {
            var trimmed = scope.TrimEnd('/');
            var last = trimmed[(trimmed.LastIndexOf('/') + 1)..];
            if (last.Length == 0 || last.Contains(':', StringComparison.Ordinal))
            {
                continue;
            }

            if (trimmed.StartsWith("http", StringComparison.OrdinalIgnoreCase) && !trimmed.Contains("onvif", StringComparison.OrdinalIgnoreCase))
            {
                // A vendor URL says where the device is from, not what it is called.
                continue;
            }

            if (last.Equals("NetworkVideoTransmitter", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            return last;
        }

        return null;
    }
}
