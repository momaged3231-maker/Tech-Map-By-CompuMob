namespace TechMap.Connector.Core.Control;

/// <summary>
/// The one channel between the window and the service.
///
/// A named pipe, because the window and the service are different processes in different
/// sessions and may be different users, and because it needs no file watcher, no polling and
/// no writable directory. The service hosts it; the window connects and says one word.
///
/// The verb list is deliberately one word long. Anything the pipe can do is something an
/// unelevated user could ask for, so it can only ask for a scan - it cannot read the token,
/// change the API address or stop the service. Everything with more consequence goes through
/// the files and the service control manager, where Windows already decides who may do it.
/// </summary>
public static class ControlPipe
{
    public const string Name = "TechMap.Connector.Control";

    /// <summary>Ask the agent to scan now, without waiting for the interval.</summary>
    public const string ScanVerb = "SCAN";

    public const string AcceptedReply = "OK scan requested";
    public const string BusyReply = "BUSY a scan is already running";
    public const string UnknownReply = "UNKNOWN verb";

    public static bool IsScanRequest(string? line) =>
        string.Equals(line?.Trim(), ScanVerb, StringComparison.OrdinalIgnoreCase);
}
