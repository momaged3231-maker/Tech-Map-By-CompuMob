namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// What a printer said about itself when it was asked, in words a person can act on.
///
/// Two facts come back from SNMP: hrPrinterStatus, which is one state, and
/// hrPrinterDetectedErrorState, which is a set of bits for the things that go wrong with paper
/// and toner. A printer can be "idle" and still have no paper in it, so the bits are what a
/// technician actually needs and the state is the fallback.
/// </summary>
public sealed record PrinterStatus
{
    /// <summary>One sentence: the conditions when there are any, otherwise the state.</summary>
    public required string Sentence { get; init; }

    /// <summary>The conditions that are true right now, in the order a person would list them.</summary>
    public IReadOnlyList<string> Conditions { get; init; } = Array.Empty<string>();

    /// <summary>True when the printer answered and nothing is wrong with it.</summary>
    public bool IsReady { get; init; }

    /// <summary>False when the printer did not report a status at all. Unknown is not the same as ready.</summary>
    public bool IsKnown { get; init; }
}

/// <summary>
/// Decodes the two SNMP objects. Read-only: this reads what a device says, and there is nothing
/// here that could change it.
/// </summary>
public static class PrinterStatusDecoder
{
    /// <summary>hrPrinterStatus.1: the device's single overall state.</summary>
    public static PrinterStatus Decode(int? printerStatus, byte[]? detectedErrorState)
    {
        var conditions = Conditions(detectedErrorState);

        if (conditions.Count > 0)
        {
            return new PrinterStatus
            {
                Sentence = string.Join(", ", conditions),
                Conditions = conditions,
                IsReady = false,
                IsKnown = true,
            };
        }

        var (sentence, ready, known) = printerStatus switch
        {
            3 => ("Ready", true, true),
            4 => ("Printing", false, true),
            5 => ("Warming up", false, true),
            // 1 "other" and 2 "unknown" are the printer saying it cannot say.
            _ => ("The printer did not report a status", false, false),
        };

        return new PrinterStatus
        {
            Sentence = sentence,
            Conditions = Array.Empty<string>(),
            IsReady = ready,
            IsKnown = known,
        };
    }

    /// <summary>
    /// The bits of hrPrinterDetectedErrorState, in the order a technician would say them. An
    /// absent or short value means the printer did not report that byte, not that it is fine.
    /// </summary>
    private static List<string> Conditions(byte[]? state)
    {
        var conditions = new List<string>();
        if (state is null || state.Length == 0)
        {
            return conditions;
        }

        var first = state[0];
        if (Bit(first, 0x80)) conditions.Add("Low on paper");
        if (Bit(first, 0x40)) conditions.Add("No paper");
        if (Bit(first, 0x20)) conditions.Add("Low on toner");
        if (Bit(first, 0x10)) conditions.Add("No toner");
        if (Bit(first, 0x08)) conditions.Add("Cover open");
        if (Bit(first, 0x04)) conditions.Add("Paper jam");
        if (Bit(first, 0x02)) conditions.Add("Offline");
        if (Bit(first, 0x01)) conditions.Add("Service requested");

        if (state.Length > 1)
        {
            var second = state[1];
            if (Bit(second, 0x80)) conditions.Add("Input tray missing");
            if (Bit(second, 0x40)) conditions.Add("Output tray missing");
            if (Bit(second, 0x20)) conditions.Add("Toner missing");
            if (Bit(second, 0x10)) conditions.Add("Output tray nearly full");
            if (Bit(second, 0x08)) conditions.Add("Output tray full");
            if (Bit(second, 0x04)) conditions.Add("Input tray empty");
            if (Bit(second, 0x02)) conditions.Add("Maintenance overdue");
        }

        return conditions;
    }

    private static bool Bit(byte value, int mask) => (value & mask) != 0;
}
