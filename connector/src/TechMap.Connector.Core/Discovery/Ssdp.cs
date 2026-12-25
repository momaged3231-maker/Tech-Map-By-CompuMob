using System.Globalization;
using System.Xml.Linq;

namespace TechMap.Connector.Core.Discovery;

/// <summary>One device's answer to an SSDP search, as the datagram gave it.</summary>
public sealed record SsdpResponse
{
    /// <summary>The service type it answered for. This is its claim, not a fact about the device.</summary>
    public required string SearchTarget { get; init; }

    /// <summary>Where its description document lives, when it offered one.</summary>
    public string? Location { get; init; }

    /// <summary>The software it said it runs, verbatim. Often the only vendor hint there is.</summary>
    public string? Server { get; init; }

    /// <summary>Its unique service name: usually uuid plus the type it is presenting.</summary>
    public string? UniqueServiceName { get; init; }

    /// <summary>True for an unsolicited NOTIFY, which arrives without anyone asking.</summary>
    public bool IsNotification { get; init; }

    /// <summary>The device's own name and maker, when its description document answered.</summary>
    public SsdpDeviceDescription? Description { get; init; }
}

/// <summary>What a device's UPnP description document says about itself.</summary>
public sealed record SsdpDeviceDescription
{
    public required string DeviceType { get; init; }

    public string? FriendlyName { get; init; }

    public string? Manufacturer { get; init; }

    public string? ModelName { get; init; }

    public string? ModelNumber { get; init; }

    public string? SerialNumber { get; init; }

    public string? PresentationUrl { get; init; }

    /// <summary>
    /// Whether the device presents itself as a printer. UPnP has a printer device type, and a
    /// device that declares it is a printer; anything else is not made one here.
    /// </summary>
    public bool SaysItIsAPrinter =>
        DeviceType.Contains("printer", StringComparison.OrdinalIgnoreCase);
}

/// <summary>
/// SSDP: the discovery half of UPnP. An M-SEARCH datagram goes out to 239.255.255.250:1900 and
/// every device that recognises it answers with a location; the description document at that
/// location is where a name, a maker and a model actually live.
///
/// The datagram alone names almost nothing, so a response without a description that parsed is
/// evidence that something is there, not a named device.
/// </summary>
public static class Ssdp
{
    /// <summary>The M-SEARCH to send. MX is how long devices may spread their answers over.</summary>
    public static string BuildSearch(string searchTarget = "ssdp:all", int mxSeconds = 2) =>
        string.Create(CultureInfo.InvariantCulture, $"""
            M-SEARCH * HTTP/1.1
            HOST: 239.255.255.250:1900
            MAN: "ssdp:discover"
            MX: {mxSeconds}
            ST: {searchTarget}

            """).Replace("\r\n", "\n", StringComparison.Ordinal).Replace("\n", "\r\n", StringComparison.Ordinal);

    /// <summary>
    /// Reads one datagram. Anything that is not an SSDP response is null: a stray packet on the
    /// port is not a device and a scan does not stop for it.
    /// </summary>
    public static SsdpResponse? Parse(string datagram)
    {
        if (string.IsNullOrWhiteSpace(datagram))
        {
            return null;
        }

        var lines = datagram.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n');
        var first = lines.Length > 0 ? lines[0].Trim() : string.Empty;
        var isNotification = first.StartsWith("NOTIFY", StringComparison.OrdinalIgnoreCase);
        if (!isNotification && !first.StartsWith("HTTP/1.1 200", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in lines.Skip(1))
        {
            var separator = line.IndexOf(':');
            if (separator <= 0)
            {
                continue;
            }

            var name = line[..separator].Trim();
            var value = line[(separator + 1)..].Trim();
            if (name.Length == 0 || headers.ContainsKey(name))
            {
                // The first value wins: a repeated header is not a reason to prefer the last one.
                continue;
            }

            headers[name] = value;
        }

        var target = headers.TryGetValue("ST", out var st) ? st : headers.GetValueOrDefault("NT");
        if (string.IsNullOrWhiteSpace(target))
        {
            // Without a search target there is nothing to say this answer is about.
            return null;
        }

        return new SsdpResponse
        {
            SearchTarget = target!,
            Location = headers.GetValueOrDefault("LOCATION"),
            Server = headers.GetValueOrDefault("SERVER"),
            UniqueServiceName = headers.GetValueOrDefault("USN"),
            IsNotification = isNotification,
        };
    }

    /// <summary>
    /// Reads the device description at the location an answer pointed to. Null when the document
    /// is not one, so a router answering with an error page is not read as a device.
    /// </summary>
    public static SsdpDeviceDescription? ParseDescription(string xml)
    {
        XDocument document;
        try
        {
            document = XDocument.Parse(xml);
        }
        catch (System.Xml.XmlException)
        {
            return null;
        }

        // Descriptions vary in namespace, so match on the element name and ignore the namespace.
        var device = document.Descendants()
            .FirstOrDefault(element => element.Name.LocalName.Equals("device", StringComparison.OrdinalIgnoreCase));
        if (device is null)
        {
            return null;
        }

        var deviceType = Child(device, "deviceType");
        if (string.IsNullOrWhiteSpace(deviceType))
        {
            // A device element without a type says nothing that can be relied on.
            return null;
        }

        return new SsdpDeviceDescription
        {
            DeviceType = deviceType!,
            FriendlyName = Child(device, "friendlyName"),
            Manufacturer = Child(device, "manufacturer"),
            ModelName = Child(device, "modelName"),
            ModelNumber = Child(device, "modelNumber"),
            SerialNumber = Child(device, "serialNumber"),
            PresentationUrl = Child(device, "presentationURL"),
        };
    }

    private static string? Child(XElement parent, string name)
    {
        var value = parent.Elements()
            .FirstOrDefault(element => element.Name.LocalName.Equals(name, StringComparison.OrdinalIgnoreCase))
            ?.Value
            ?.Trim();
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }
}
