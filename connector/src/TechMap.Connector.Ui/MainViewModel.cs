using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.CompilerServices;
using System.ServiceProcess;
using TechMap.Connector.Core.Control;
using TechMap.Connector.Core.Diagnostics;

namespace TechMap.Connector.Ui;

/// <summary>One row in the device table.</summary>
public sealed record DeviceRow(string Address, string Mac, string Name, string FoundBy, string Icmp);

/// <summary>
/// Everything the window shows, read from the two files the service writes and from Windows
/// itself. No state lives here that is not either on disk or in the service - closing the
/// window must not change anything, and reopening it must show the truth.
/// </summary>
public sealed class MainViewModel : INotifyPropertyChanged
{
    private readonly string _dataDirectory;
    private string _stateText = "reading";
    private string _stateDetail = string.Empty;
    private string _siteText = "unknown";
    private string _apiText = "unknown";
    private string _serviceText = "checking";
    private string _lastScanWhen = "never";
    private string _lastScanLine = "No scan has run yet on this machine.";
    private string _probed = "-";
    private string _responding = "-";
    private string _found = "-";
    private string _emptyText = "Loading.";
    private bool _hasDevices;
    private string _logText = string.Empty;
    private string _spoolText = string.Empty;
    private bool _scanBusy;
    private System.Windows.Media.Brush _stateBrush = System.Windows.Media.Brushes.Gray;
    private System.Windows.Media.Brush _stateInk = System.Windows.Media.Brushes.White;

    public MainViewModel(string dataDirectory)
    {
        _dataDirectory = dataDirectory;
    }

    public event PropertyChangedEventHandler? PropertyChanged;

    public ObservableCollection<DeviceRow> Devices { get; } = new();

    public string StateText { get => _stateText; private set => Set(ref _stateText, value); }

    public string StateDetail { get => _stateDetail; private set => Set(ref _stateDetail, value); }

    public string SiteText { get => _siteText; private set => Set(ref _siteText, value); }

    public string ApiText { get => _apiText; private set => Set(ref _apiText, value); }

    public string ServiceText { get => _serviceText; private set => Set(ref _serviceText, value); }

    public string LastScanWhen { get => _lastScanWhen; private set => Set(ref _lastScanWhen, value); }

    public string LastScanLine { get => _lastScanLine; private set => Set(ref _lastScanLine, value); }

    public string Probed { get => _probed; private set => Set(ref _probed, value); }

    public string Responding { get => _responding; private set => Set(ref _responding, value); }

    public string Found { get => _found; private set => Set(ref _found, value); }

    public string EmptyText { get => _emptyText; private set => Set(ref _emptyText, value); }

    public bool HasDevices { get => _hasDevices; private set => Set(ref _hasDevices, value); }

    public bool ShowEmpty => !HasDevices;

    public string LogText { get => _logText; private set => Set(ref _logText, value); }

    public string SpoolText { get => _spoolText; private set => Set(ref _spoolText, value); }

    public bool ScanBusy { get => _scanBusy; private set => Set(ref _scanBusy, value); }

    public System.Windows.Media.Brush StateBrush { get => _stateBrush; private set => Set(ref _stateBrush, value); }

    public System.Windows.Media.Brush StateInk { get => _stateInk; private set => Set(ref _stateInk, value); }

    /// <summary>Reads the files and Windows state. Cheap enough to run on a five-second timer.</summary>
    public void Refresh()
    {
        var status = ConnectorStatus.Read(_dataDirectory);
        var lastScan = LastScan.Read(_dataDirectory);

        ServiceText = ServiceState();

        if (status is null)
        {
            SetState("the service has not reported yet", "warning", "No status file yet. The service writes one as soon as it starts.");
        }
        else
        {
            var tone = status.State switch
            {
                "idle" or "enrolled" => "success",
                "scanning" => "info",
                "send-failed" or "stopped" or "no-consent" or "no-credentials" => "warning",
                _ => "muted",
            };

            SetState(ConnectorState.Describe(status.State), tone, status.Detail ?? string.Empty);
            SpoolText = status.SpoolDepth == 0
                ? "Nothing waiting to be sent."
                : $"{status.SpoolDepth} item{(status.SpoolDepth == 1 ? string.Empty : "s")} waiting to be sent.";
            ApiText = status.ApiBaseUrl ?? "unknown";
        }

        SiteText = lastScan?.Subnets.Count > 0 ? string.Join(", ", lastScan.Subnets) : "no ranges reported yet";

        if (lastScan is null)
        {
            LastScanWhen = "never";
            LastScanLine = status?.State == "scanning"
                ? "A scan is running now. On a /24 that takes a few minutes."
                : "No scan has run yet on this machine.";
            Probed = Responding = Found = "-";
            Devices.Clear();
            HasDevices = false;
            EmptyText = "Nothing has been scanned yet. Press Scan now, or wait for the next scheduled scan.";
        }
        else
        {
            var local = lastScan.FinishedAt.ToLocalTime();
            LastScanWhen = local.ToString("ddd d MMM, HH:mm");
            var seconds = Math.Max(1, (int)(lastScan.FinishedAt - lastScan.StartedAt).TotalSeconds);
            LastScanLine =
                $"Finished {local:HH:mm} after {seconds}s, over {string.Join(", ", lastScan.Subnets)}. " +
                (lastScan.Errors > 0 ? $"{lastScan.Errors} addresses could not be read." : "No errors.");

            Probed = lastScan.HostsProbed.ToString("N0");
            Responding = lastScan.HostsResponding.ToString("N0");
            Found = lastScan.DevicesIdentified.ToString("N0");

            var rows = lastScan.Devices
                .Select(device => new DeviceRow(
                    device.Address,
                    device.Mac ?? "-",
                    device.DisplayName,
                    device.FoundBy,
                    device.AnsweredIcmp ? "yes" : "no"))
                .ToList();

            Devices.Clear();
            foreach (var row in rows)
            {
                Devices.Add(row);
            }

            HasDevices = rows.Count > 0;
            EmptyText = "The scan found nothing on these ranges. Every address was probed; none answered a ping and none was in this machine's ARP cache. " +
                        "A device that blocks ICMP and is not in the ARP cache cannot be found at all.";
        }

        ScanBusy = status?.State == "scanning";
        OnPropertyChanged(nameof(ShowEmpty));
        LogText = ReadLog();
    }

    private void SetState(string text, string tone, string detail)
    {
        StateText = text;
        StateDetail = detail;

        var (background, ink) = tone switch
        {
            "success" => ("SuccessSoftBrush", "SuccessBrush"),
            "warning" => ("WarningSoftBrush", "WarningBrush"),
            "danger" => ("DangerSoftBrush", "DangerBrush"),
            "info" => ("InfoSoftBrush", "InfoBrush"),
            _ => ("Surface3Brush", "Text2Brush"),
        };

        StateBrush = Resource(background);
        StateInk = Resource(ink);
    }

    private static System.Windows.Media.Brush Resource(string key) =>
        System.Windows.Application.Current?.TryFindResource(key) as System.Windows.Media.Brush
        ?? System.Windows.Media.Brushes.Gray;

    private static string ServiceState()
    {
        try
        {
            using var service = new ServiceController("TechMapConnector");
            return service.Status switch
            {
                ServiceControllerStatus.Running => "running",
                ServiceControllerStatus.StartPending => "starting",
                ServiceControllerStatus.StopPending => "stopping",
                ServiceControllerStatus.Stopped => "stopped",
                _ => service.Status.ToString().ToLowerInvariant(),
            };
        }
        catch (InvalidOperationException)
        {
            // Not installed at all, which is a different sentence from stopped.
            return "not installed";
        }
        catch (Exception exception) when (exception is System.ComponentModel.Win32Exception or UnauthorizedAccessException)
        {
            return "state not readable";
        }
    }

    /// <summary>
    /// The agent's own lines. The service writes them to the Application event log under its
    /// name, which is the only place a service without a console can speak.
    /// </summary>
    private string ReadLog()
    {
        try
        {
            if (!EventLog.SourceExists("TechMap Connector"))
            {
                return "The agent has not logged anything yet. Its lines appear here once the service starts.";
            }

            var log = new EventLog("Application");
            var lines = log.Entries
                .Cast<EventLogEntry>()
                .Where(entry => string.Equals(entry.Source, "TechMap Connector", StringComparison.OrdinalIgnoreCase))
                .Reverse()
                .Take(40)
                .Select(entry => $"{entry.TimeGenerated:HH:mm:ss}  {Level(entry.EntryType)}  {entry.Message.Trim()}")
                .ToList();

            return lines.Count == 0
                ? "The agent has not logged anything yet."
                : string.Join(Environment.NewLine, lines);
        }
        catch (Exception exception) when (exception is InvalidOperationException or System.Security.SecurityException or UnauthorizedAccessException or IOException)
        {
            return $"The event log could not be read: {exception.Message}";
        }
    }

    private static string Level(EventLogEntryType type) => type switch
    {
        EventLogEntryType.Error => "ERROR",
        EventLogEntryType.Warning => "WARN ",
        _ => "INFO ",
    };

    /// <summary>Asks the running service for a scan over the control pipe.</summary>
    public async Task<string> ScanNowAsync()
    {
        try
        {
            using var client = new NamedPipeClientStream(".", ControlPipe.Name, PipeDirection.InOut, PipeOptions.Asynchronous);
            await client.ConnectAsync(3000);

            using var writer = new StreamWriter(client) { AutoFlush = true };
            using var reader = new StreamReader(client);

            await writer.WriteLineAsync(ControlPipe.ScanVerb);
            var reply = await reader.ReadLineAsync();

            return reply ?? "the service closed the connection without answering";
        }
        catch (System.TimeoutException)
        {
            return "the service is not running, so nothing can scan. Start it from Services, or reboot.";
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception)
        {
            return $"the service could not be reached: {exception.Message}";
        }
    }

    private void Set<T>(ref T field, T value, [CallerMemberName] string? name = null)
    {
        if (EqualityComparer<T>.Default.Equals(field, value))
        {
            return;
        }

        field = value;
        OnPropertyChanged(name);
    }

    private void OnPropertyChanged(string? name) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}
