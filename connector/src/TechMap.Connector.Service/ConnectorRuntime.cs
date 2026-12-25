namespace TechMap.Connector.Service;

/// <summary>
/// What the control pipe and the worker share: whether a scan is running, and whether someone
/// asked for one.
///
/// The request is a signal rather than a flag the worker polls, so "Scan now" starts within a
/// second instead of within the loop's thirty. The signal is one deep: a second press while a
/// request is already pending adds nothing, which is the right answer - the scan is coming.
/// </summary>
public sealed class ConnectorRuntime
{
    private readonly SemaphoreSlim _requested = new(0, 1);
    private volatile bool _scanning;

    public bool IsScanning => _scanning;

    public void RequestScan()
    {
        try
        {
            _requested.Release();
        }
        catch (SemaphoreFullException)
        {
            // One is already pending; the person pressed twice.
        }
    }

    /// <summary>Waits for a request, or for the loop's own interval, whichever comes first.</summary>
    public async Task<bool> WaitForRequestAsync(TimeSpan timeout, CancellationToken cancellationToken) =>
        await _requested.WaitAsync(timeout, cancellationToken);

    public void EnterScan() => _scanning = true;

    public void LeaveScan() => _scanning = false;
}
