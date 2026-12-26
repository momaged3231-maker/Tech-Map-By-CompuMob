using TechMap.Connector.Core.Diagnostics;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// Gives an otherwise unnamed device a type from the evidence the probes already collected.
///
/// A type a device announced itself (WS-Discovery, UPnP, mDNS) is Observed and is never
/// replaced here. Everything in this file is an inference: it is labelled Inferred and
/// names the evidence that led to it, so a technician can tell "the device said it is a
/// printer" from "port 9100 answered, so it looks like a printer".
/// </summary>
public static class DeviceTypes
{
    /// <summary>Adds one inferred "type" value when no probe announced one.</summary>
    public static DiscoveredDevice Enrich(DiscoveredDevice device)
    {
        if (device.Values.Any(value => value.Field == "type"))
        {
            return device;
        }

        if (IsPrinterPort(device.Values, out var port))
        {
            return WithType(device, "Printer", DiscoveryMethod.PortProbe, $"TCP {port} answered, a printer port");
        }

        // Most specific claims first. Each rule only fires when a word the rule looks for
        // actually appears in a value the device or a probe produced, and that value's own
        // method is carried onto the inference.
        var rules = new (string Type, string[] Words)[]
        {
            ("NVR", new[] { "nvr", "network video recorder", "dvr", "digital video recorder" }),
            ("Camera", new[] { "camera", "ipcam", "network video", "video encoder", "hikvision", "dahua", "uniview", "tiandy", "axis communications" }),
            ("Printer", new[] { "printer", "laserjet", "taskalfa", "multifunction", "mfp", "epson", "kyocera", "ricoh", "brother", "zebra", "canon inc" }),
            ("Firewall", new[] { "firewall", "utm", "vpn gateway" }),
            ("Access Point", new[] { "access point", "wireless ap", "wi-fi ap", "wap", "wlan ap" }),
            ("Router", new[] { "router", "gateway", "huawei technologies", "mikrotik", "fortinet" }),
            ("Switch", new[] { "switch", "switching", "poe", "lldp" }),
            ("UPS", new[] { "uninterruptible", " ups", "ups " }),
            ("NAS", new[] { "nas", "synology", "qnap", "network storage" }),
            ("Computer", new[] { "windows", "workstation", "desktop", "laptop" }),
        };

        foreach (var (type, words) in rules)
        {
            if (FindEvidence(device, words, out var method, out var field))
            {
                return WithType(device, type, method, $"inferred from {field}");
            }
        }

        return device;
    }

    private static DiscoveredDevice WithType(DiscoveredDevice device, string type, DiscoveryMethod method, string reason) =>
        device with
        {
            Values = device.Values.Append(new ObservedValue
            {
                Field = "type",
                Value = type,
                Source = EvidenceSource.Inferred,
                Method = method,
                Detail = reason,
            }).ToList(),
        };

    /// <summary>Where did one of these words come from, and which probe said it?</summary>
    private static bool FindEvidence(
        DiscoveredDevice device,
        string[] words,
        out DiscoveryMethod method,
        out string field)
    {
        if (WordsIn(device.SysDescr, words))
        {
            method = DiscoveryMethod.Snmp;
            field = "sysDescr";
            return true;
        }

        if (WordsIn(device.SysObjectId, words))
        {
            method = DiscoveryMethod.Snmp;
            field = "sysObjectID";
            return true;
        }

        if (WordsIn(device.Vendor, words))
        {
            method = DiscoveryMethod.MacOui;
            field = "the MAC prefix or SNMP vendor";
            return true;
        }

        foreach (var value in device.Values)
        {
            if (WordsIn(value.Value, words))
            {
                method = value.Method;
                field = $"\"{value.Value}\" ({DiscoveryMethodNames.Describe(value.Method)})";
                return true;
            }
        }

        method = DiscoveryMethod.Snmp;
        field = string.Empty;
        return false;
    }

    private static bool WordsIn(string? text, string[] words) =>
        !string.IsNullOrWhiteSpace(text) && words.Any(word => text.Contains(word, StringComparison.OrdinalIgnoreCase));

    private static bool IsPrinterPort(IReadOnlyList<ObservedValue> values, out int port)
    {
        foreach (var value in values.Where(v => v.Field == "open port" && v.Value is not null))
        {
            if (int.TryParse(value.Value, out port) &&
                (port == PortProbe.Ipp || port == PortProbe.JetDirect || port == PortProbe.Lpd))
            {
                return true;
            }
        }

        port = 0;
        return false;
    }
}
