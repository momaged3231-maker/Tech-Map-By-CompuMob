using System.Text;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// What a scan found, said the way a technician would say it at the end of a job: how many
/// printers, which one is which, how each was found, and which ones still have no name.
///
/// Printers get their own line because they are the devices a person has to walk to when they
/// are wrong. A count with no names is a number; a count with names is something he can check
/// against the shop floor.
/// </summary>
public sealed record DiscoverySummary
{
    /// <summary>Devices that said, or gave evidence, that they are printers.</summary>
    public IReadOnlyList<LadderDevice> Printers { get; init; } = Array.Empty<LadderDevice>();

    /// <summary>Devices that are something else, or nothing in particular.</summary>
    public int Others { get; init; }

    /// <summary>Devices nothing named: no name, no model, no vendor.</summary>
    public int Unnamed { get; init; }

    /// <summary>One line per printer, in address order.</summary>
    public IReadOnlyList<string> PrinterLines { get; init; } = Array.Empty<string>();

    /// <summary>The whole thing in one sentence, for a run record or a tray notification.</summary>
    public string Sentence { get; init; } = string.Empty;

    public static DiscoverySummary Of(IReadOnlyList<LadderDevice> devices)
    {
        var printers = devices.Where(IsPrinter).ToList();
        var others = devices.Count - printers.Count;
        var unnamed = devices.Count(device => device.Name is null && device.Model is null && device.Manufacturer is null);

        var lines = printers.Select(PrinterLine).ToList();

        var sentence = new StringBuilder();
        sentence.Append(printers.Count switch
        {
            0 => "No printers found.",
            1 => "1 printer found.",
            _ => $"{printers.Count} printers found.",
        });

        if (printers.Count > 0)
        {
            var unnamedPrinters = printers.Count(printer => printer.Name is null);
            sentence.Append(' ').Append(unnamedPrinters > 0
                ? $"{unnamedPrinters} of them published no name."
                : "Each one published a name.");
        }

        if (others > 0)
        {
            sentence.Append($" {others} other device{(others == 1 ? string.Empty : "s")} answered.");
        }

        if (unnamed > 0)
        {
            sentence.Append($" {unnamed} device{(unnamed == 1 ? string.Empty : "s")} stayed unnamed.");
        }

        return new DiscoverySummary
        {
            Printers = printers,
            Others = others,
            Unnamed = unnamed,
            PrinterLines = lines,
            Sentence = sentence.ToString(),
        };
    }

    /// <summary>
    /// One printer in one line: what it calls itself, what model it gave, how it was found, and
    /// what is still missing.
    /// </summary>
    public static string PrinterLine(LadderDevice printer)
    {
        var name = printer.Name ?? printer.Model ?? "A printer with no name";
        var model = printer.Name is not null && printer.Model is not null ? $" ({printer.Model})" : string.Empty;
        var found = printer.FoundBy.Count == 0
            ? "found by nothing that said so"
            : $"found by {string.Join(" and ", printer.FoundBy.Select(MethodName))}";

        var missing = printer.Name is null
            ? ", and it published no name"
            : printer.Model is null
                ? ", and it gave no model"
                : string.Empty;

        return $"{name}{model} at {printer.Address}, {found}{missing}.";
    }

    private static bool IsPrinter(LadderDevice device) =>
        device.Values.Any(value => value.Field == "type" && value.Value.Equals("Printer", StringComparison.OrdinalIgnoreCase))
        || device.Values.Any(value => value.Field == "looks like a printer");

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
