using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Api;

/// <summary>
/// Writes the ladder's values into the field dictionary the API already accepts, with where each
/// came from beside it.
///
/// Two forms, on purpose. The dotted keys keep the structure, so a screen can say "model:
/// EPSON TM-T88VI, observed by SSDP" instead of a bare string. The "evidence" line is the same
/// facts as one sentence, because a value without its source is exactly what made a scan look
/// more certain than it was.
///
/// The first value for a field wins the plain key and the dotted keys: the ladder orders the
/// best answer first, and a second name from a weaker probe does not displace it.
/// </summary>
public static class ObservationProvenance
{
    public static Dictionary<string, string?> Apply(
        Dictionary<string, string?> fields,
        IReadOnlyList<ObservedValue> values)
    {
        var claimed = new HashSet<string>(StringComparer.Ordinal);
        var sentences = new List<string>();

        foreach (var value in values)
        {
            var key = value.Field;
            if (claimed.Add(key))
            {
                if (!fields.TryGetValue(key, out var existing) || string.IsNullOrWhiteSpace(existing))
                {
                    fields[key] = value.Value;
                }

                fields[$"{key}.source"] = Source(value.Source);
                fields[$"{key}.method"] = Method(value.Method);
                if (value.Detail is not null)
                {
                    fields[$"{key}.detail"] = value.Detail;
                }
            }

            sentences.Add($"{key}: {value.Describe()}");
        }

        if (sentences.Count > 0)
        {
            fields["evidence"] = string.Join("; ", sentences);
        }

        return fields;
    }

    private static string Source(EvidenceSource source) => source switch
    {
        EvidenceSource.Observed => "observed",
        EvidenceSource.Inferred => "inferred",
        _ => "documented",
    };

    private static string Method(DiscoveryMethod method) => method switch
    {
        DiscoveryMethod.Snmp => "snmp",
        DiscoveryMethod.Arp => "arp",
        DiscoveryMethod.Icmp => "icmp",
        DiscoveryMethod.IcmpAndArp => "icmp-and-arp",
        DiscoveryMethod.WsDiscovery => "ws-discovery",
        DiscoveryMethod.Onvif => "onvif",
        DiscoveryMethod.Ssdp => "ssdp",
        DiscoveryMethod.Mdns => "mdns",
        DiscoveryMethod.PortProbe => "port-probe",
        DiscoveryMethod.ReverseDns => "reverse-dns",
        DiscoveryMethod.NetBios => "netbios",
        DiscoveryMethod.HttpTitle => "http-title",
        DiscoveryMethod.MacOui => "mac-oui",
        _ => "unknown",
    };
}
