using System.Globalization;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// Turns what a device answered into an identity, in a fixed order of trust.
///
/// The order is the whole point: a serial number survives a re-address and a rename, a MAC
/// survives a re-address, a fingerprint only says what model it is, and an address says
/// nothing at all. Every finding carries the confidence it earned, so the server can never
/// mistake a fingerprint for a serial.
/// </summary>
public static class DeviceIdentifier
{
    /// <summary>OIDs read for identity, kept in one place so the adapter and the tests agree.</summary>
    public static readonly IReadOnlyList<string> IdentityOids = new[]
    {
        "1.3.6.1.2.1.1.1.0",   // sysDescr
        "1.3.6.1.2.1.1.2.0",   // sysObjectID
        "1.3.6.1.2.1.1.5.0",   // sysName
        "1.3.6.1.2.1.1.3.0",   // sysUpTime
    };

    /// <summary>
    /// A device the sweep found and SNMP could not identify: an address, and its MAC when the
    /// ARP cache knew it. This is the point of the sweep - a phone, a printer or a router that
    /// has never spoken SNMP is still a device on this network.
    /// </summary>
    public static DiscoveredDevice FromSweep(SweepCandidate candidate)
    {
        var mac = string.IsNullOrWhiteSpace(candidate.Mac) ? null : candidate.Mac;

        return new DiscoveredDevice
        {
            DeviceKey = mac is null ? $"addr:{candidate.Address}" : $"mac:{mac}",
            Confidence = mac is null ? IdentityConfidence.AddressOnly : IdentityConfidence.Mac,
            Address = candidate.Address,
            Mac = mac,
            AnsweredIcmp = candidate.AnsweredIcmp,
            Method = candidate.AnsweredIcmp
                ? (mac is null ? DiscoveryMethod.Icmp : DiscoveryMethod.IcmpAndArp)
                : DiscoveryMethod.Arp,
        };
    }

    public static DiscoveredDevice Identify(
        string address,
        IReadOnlyDictionary<string, string> scalars,
        IReadOnlyList<ObservedInterface> interfaces,
        IReadOnlyList<ObservedNeighbour> neighbours,
        string? chassisSerial)
    {
        scalars.TryGetValue("1.3.6.1.2.1.1.5.0", out var sysName);
        scalars.TryGetValue("1.3.6.1.2.1.1.1.0", out var sysDescr);
        scalars.TryGetValue("1.3.6.1.2.1.1.2.0", out var sysObjectId);

        var serial = Normalise(chassisSerial);
        var mac = interfaces
            .Select(iface => NormaliseMac(iface.Mac))
            .Where(candidate => candidate is not null)
            .Select(candidate => candidate!)
            .OrderBy(candidate => candidate, StringComparer.Ordinal)
            .FirstOrDefault();

        var (deviceKey, confidence) = serial is not null
            ? ($"serial:{serial}", IdentityConfidence.Serial)
            : mac is not null
                ? ($"mac:{mac}", IdentityConfidence.Mac)
                : sysObjectId is not null || sysDescr is not null
                    ? ($"addr:{address}", IdentityConfidence.Fingerprint)
                    : ($"addr:{address}", IdentityConfidence.AddressOnly);

        return new DiscoveredDevice
        {
            DeviceKey = deviceKey,
            Confidence = confidence,
            Address = address,
            SysName = string.IsNullOrWhiteSpace(sysName) ? null : sysName.Trim(),
            SysDescr = string.IsNullOrWhiteSpace(sysDescr) ? null : sysDescr.Trim(),
            SysObjectId = string.IsNullOrWhiteSpace(sysObjectId) ? null : sysObjectId.Trim(),
            ChassisSerial = serial,
            Vendor = VendorFrom(sysObjectId),
            Model = ModelFrom(sysDescr),
            Mac = mac,
            Method = DiscoveryMethod.Snmp,
            Interfaces = interfaces,
            Neighbours = neighbours,
        };
    }

    /// <summary>
    /// Enterprise numbers from the IANA registry, covering the network, CCTV and printer
    /// makers Compu Mob actually meets. An unknown number is null, never guessed: a wrong
    /// vendor in a candidate wastes a person's attention.
    /// </summary>
    private static readonly IReadOnlyDictionary<string, string> EnterpriseVendors = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["9"] = "Cisco",
        ["11"] = "Hewlett-Packard",
        ["171"] = "D-Link",
        ["253"] = "Xerox",
        ["311"] = "Microsoft",
        ["367"] = "Ricoh",
        ["368"] = "Axis Communications",
        ["890"] = "ZyXEL",
        ["1248"] = "Seiko Epson",
        ["1347"] = "Kyocera",
        ["1916"] = "Extreme Networks",
        ["2011"] = "Huawei",
        ["2435"] = "Brother",
        ["2636"] = "Juniper",
        ["30065"] = "Arista",
        ["3683"] = "Honeywell",
        ["3967"] = "Bosch",
        ["4526"] = "Netgear",
        ["6574"] = "Synology",
        ["6889"] = "Avaya",
        ["8072"] = "net-snmp",
        ["10642"] = "Zebra",
        ["11863"] = "TP-Link",
        ["12356"] = "Fortinet",
        ["14823"] = "Aruba",
        ["14988"] = "MikroTik",
        ["20998"] = "Honeywell",
        ["24681"] = "QNAP",
        ["36849"] = "Hanwha Vision",
        ["37496"] = "Dahua",
        ["39165"] = "Hikvision",
        ["39747"] = "Uniview",
        ["41112"] = "Ubiquiti",
        ["60913"] = "Tiandy",
    };

    public static string? VendorFrom(string? sysObjectId)
    {
        if (string.IsNullOrWhiteSpace(sysObjectId))
        {
            return null;
        }

        var oid = sysObjectId.Trim();
        const string prefix = "1.3.6.1.4.1.";
        if (!oid.StartsWith(prefix, StringComparison.Ordinal))
        {
            return null;
        }

        var rest = oid[prefix.Length..];
        var dot = rest.IndexOf('.');
        var enterprise = dot < 0 ? rest : rest[..dot];
        return EnterpriseVendors.TryGetValue(enterprise, out var vendor) ? vendor : null;
    }

    /// <summary>
    /// A model guess from the first line of sysDescr. It is a guess and is labelled one by
    /// the candidate's confidence; nothing treats it as a fact.
    /// </summary>
    public static string? ModelFrom(string? sysDescr)
    {
        if (string.IsNullOrWhiteSpace(sysDescr))
        {
            return null;
        }

        var firstLine = sysDescr.Split('\n', '\r')[0].Trim();
        return firstLine.Length == 0 ? null : (firstLine.Length > 120 ? firstLine[..120] : firstLine);
    }

    /// <summary>Trims a serial and drops the placeholders devices use for "I do not have one".</summary>
    public static string? Normalise(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        var upper = trimmed.ToUpper(CultureInfo.InvariantCulture);
        if (upper is "N/A" or "NA" or "NONE" or "UNKNOWN" or "0" or "NULL" or "NOT AVAILABLE")
        {
            return null;
        }

        return trimmed;
    }

    /// <summary>
    /// Lower-case colon-separated, and null for the addresses that are not a device identity:
    /// the all-zero MAC, broadcast, and the locally-administered virtual ones that change on
    /// every boot.
    /// </summary>
    public static string? NormaliseMac(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var hex = new string(value.Where(Uri.IsHexDigit).ToArray()).ToLowerInvariant();
        if (hex.Length != 12)
        {
            return null;
        }

        if (hex is "000000000000" or "ffffffffffff")
        {
            return null;
        }

        var bytes = new string[6];
        for (var index = 0; index < 6; index++)
        {
            bytes[index] = hex.Substring(index * 2, 2);
        }

        var normalised = string.Join(':', bytes);

        // The second-least-significant bit of the first octet marks a locally administered
        // address: virtual adapters, hypervisor bridges, VPN interfaces. They are not an
        // identity for a device.
        var first = Convert.ToByte(bytes[0], 16);
        if ((first & 0x02) != 0)
        {
            return null;
        }

        return normalised;
    }
}
