using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// The SNMP objects worth reading, and what may be concluded from them.
///
/// All of these are reads. The interface the connector walks devices through has no Set on it,
/// and nothing here could write even if a value looked wrong.
/// </summary>
public static class SnmpObjects
{
    public const string SysDescr = "1.3.6.1.2.1.1.1.0";
    public const string SysName = "1.3.6.1.2.1.1.5.0";
    public const string SysObjectId = "1.3.6.1.2.1.1.2.0";

    /// <summary>The printer's own name, where the Printer MIB is supported.</summary>
    public const string PrinterName = "1.3.6.1.2.1.43.5.1.1.16.1";

    /// <summary>hrPrinterStatus.1: idle, printing, warmup, or the device saying it cannot say.</summary>
    public const string PrinterStatus = "1.3.6.1.2.1.25.3.5.1.1.1";

    /// <summary>hrPrinterDetectedErrorState.1: the paper, toner, cover and jam bits.</summary>
    public const string PrinterErrorState = "1.3.6.1.2.1.25.3.5.1.2.1";

    /// <summary>Everything one read of a device asks for.</summary>
    public static readonly IReadOnlyList<string> ForADevice = new[]
    {
        SysDescr, SysName, SysObjectId, PrinterName, PrinterStatus, PrinterErrorState,
    };
}

/// <summary>
/// Turns what a device answered over SNMP into values that say where they came from.
///
/// The line this draws: a name the device published is observed, and a description it published
/// is observed, but a model pulled out of free text is not - sysDescr is a sentence a vendor
/// wrote, and reading "EPSON TM-T88VI" out of it would be this code guessing. That is left to a
/// probe that gets the model as a field, such as the printer's own IPP attributes or its mDNS
/// TXT record, and until then the model is unknown rather than plausible.
/// </summary>
public static class SnmpIdentity
{
    public static IReadOnlyList<ObservedValue> Read(IReadOnlyDictionary<string, string> objects)
    {
        var values = new List<ObservedValue>();

        if (TryGet(objects, SnmpObjects.PrinterName, out var printerName))
        {
            values.Add(Value("name", printerName, "prtGeneralPrinterName"));
        }

        if (TryGet(objects, SnmpObjects.SysName, out var sysName))
        {
            values.Add(Value("name", sysName, "sysName"));
        }

        if (TryGet(objects, SnmpObjects.SysDescr, out var sysDescr))
        {
            values.Add(Value("description", FirstLine(sysDescr), "sysDescr"));
        }

        if (TryGet(objects, SnmpObjects.SysObjectId, out var objectId))
        {
            values.Add(Value("object id", objectId, "sysObjectID"));
        }

        return values;
    }

    /// <summary>
    /// The model, and it is always null here: no field this read can see carries one. It exists
    /// so the caller has to decide where a model comes from instead of falling back to text.
    /// </summary>
    public static string? Model(IReadOnlyDictionary<string, string> objects) => null;

    private static ObservedValue Value(string field, string value, string detail) => new()
    {
        Field = field,
        Value = value,
        Source = EvidenceSource.Observed,
        Method = DiscoveryMethod.Snmp,
        Detail = detail,
    };

    private static bool TryGet(IReadOnlyDictionary<string, string> objects, string oid, out string value)
    {
        if (objects.TryGetValue(oid, out var found) && !string.IsNullOrWhiteSpace(found))
        {
            value = found.Trim();
            return true;
        }

        value = string.Empty;
        return false;
    }

    /// <summary>A description is often several lines; the first one is what names the thing.</summary>
    private static string FirstLine(string text)
    {
        var line = text.Replace("\r", string.Empty, StringComparison.Ordinal).Split('\n')[0].Trim();
        return line.Length > 200 ? line[..200] : line;
    }
}
