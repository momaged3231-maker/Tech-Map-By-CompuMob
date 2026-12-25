using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>What a port probe found, and what it is allowed to conclude from it.</summary>
public sealed record PrinterEvidence
{
    /// <summary>True when a port only a printer usually answers on was open.</summary>
    public required bool LooksLikeAPrinter { get; init; }

    /// <summary>One value per fact, each carrying where it came from.</summary>
    public required IReadOnlyList<ObservedValue> Values { get; init; }

    /// <summary>One sentence for a technician, including what has not been confirmed.</summary>
    public required string Sentence { get; init; }
}

/// <summary>
/// The port probe: 631 IPP, 9100 raw printing, 515 LPD.
///
/// This is what catches the receipt printers that announce nothing - the Epson TM and Xprinter
/// boxes behind a till listen on 9100 and speak none of the discovery protocols. But a port
/// being open is evidence, not proof: something is there and it answers on a printing port.
/// Only the device's own answer - an IPP attribute set, a status read over SNMP, a name it
/// publishes - promotes it to a printer, and that promotion happens in the probe that got the
/// answer, not here.
/// </summary>
public static class PortProbe
{
    public const int Ipp = 631;
    public const int JetDirect = 9100;
    public const int Lpd = 515;

    /// <summary>The ports worth trying when looking for a printer.</summary>
    public static readonly IReadOnlyList<int> PrinterPorts = new[] { Ipp, JetDirect, Lpd };

    /// <summary>
    /// Reads the open ports into evidence. The vendor is passed in rather than guessed: whatever
    /// supplies it must be able to say where it came from, and this must not invent one.
    /// </summary>
    public static PrinterEvidence Inspect(IReadOnlyList<int> openPorts, string? vendor)
    {
        var values = new List<ObservedValue>();
        var open = new List<int>();

        foreach (var port in PrinterPorts)
        {
            if (!openPorts.Contains(port))
            {
                continue;
            }

            open.Add(port);
            values.Add(new ObservedValue
            {
                Field = "open port",
                Value = port.ToString(System.Globalization.CultureInfo.InvariantCulture),
                Source = EvidenceSource.Observed,
                Method = DiscoveryMethod.PortProbe,
                Detail = $"TCP {port} answered",
            });
        }

        if (open.Count == 0)
        {
            return new PrinterEvidence
            {
                LooksLikeAPrinter = false,
                Values = values,
                Sentence = "No printer port answered.",
            };
        }

        var ports = string.Join(", ", open.Select(port => port.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        var vendorPart = string.IsNullOrWhiteSpace(vendor) ? string.Empty : $" and the MAC prefix says {vendor}";
        var sentence =
            $"Looks like a printer: {ports} answered{vendorPart}. Nothing on the device has confirmed it yet.";

        values.Add(new ObservedValue
        {
            Field = "looks like a printer",
            Value = "likely",
            Source = EvidenceSource.Inferred,
            Method = DiscoveryMethod.PortProbe,
            Detail = $"open {ports}{vendorPart}",
        });

        return new PrinterEvidence
        {
            LooksLikeAPrinter = true,
            Values = values,
            Sentence = sentence,
        };
    }
}
