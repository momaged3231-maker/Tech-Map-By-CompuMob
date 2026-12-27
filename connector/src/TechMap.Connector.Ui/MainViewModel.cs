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
public sealed class DeviceRow : INotifyPropertyChanged
{
    private bool _selected;

    public DeviceRow(string address, string mac, string name, string foundBy, string icmp, string status)
    {
        Address = address;
        Mac = mac;
        Name = name;
        FoundBy = foundBy;
        Icmp = icmp;
        Status = status;
    }

    public string Address { get; }
    public string Mac { get; }
    public string Name { get; }
    public string FoundBy { get; }
    public string Icmp { get; }
    public string Status { get; }
    public bool Selected
    {
        get => _selected;
        set
        {
            if (_selected == value) return;
            _selected = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(Selected)));
        }
    }

    public event PropertyChangedEventHandler? PropertyChanged;
}

/// <summary>What Windows says about the service, in words the rail can show.</summary>
internal sealed record ServiceState(string Text, bool Running, bool Installed);

/// <summary>
/// Everything the window shows, read from the two files the service writes and from Windows
/// itself. No state lives here that is not either on disk or in the service - closing the
/// window must not change anything, and reopening it must show the truth.
///
/// The service can be stopped, and a stopped service writes nothing. So every number that comes
/// from status.json is shown with the time it was written, and the rail says plainly when that
/// is the last thing the agent said rather than what it is doing now.
/// </summary>
public sealed class MainViewModel : INotifyPropertyChanged
{
    private readonly string _dataDirectory;
    private string _stateText = "reading";
    private string _stateDetail = string.Empty;
    private string _siteText = "unknown";
    private string _apiText = "unknown";
    private string _serviceText = "checking";
    private bool _serviceRunning;
    private bool _serviceInstalled = true;
    private bool _serviceBusy;
    private string _reportText = string.Empty;
    private string _note = string.Empty;
    private string _lastScanWhen = "never";
    private string _lastScanLine = "No scan has run yet on this machine.";
    private string _probed = "-";
    private string _responding = "-";
    private string _found = "-";
    private string _emptyText = "Loading.";
    private bool _hasDevices;
    private string _logText = string.Empty;
    private string _spoolText = string.Empty;
    private string _stoppedText = "Nothing is being scanned or sent until the agent runs.";
    private bool _scanBusy;
    private bool _scanRequesting;
    private DateTimeOffset _logReadAt = DateTimeOffset.MinValue;
    private bool _logReading;
    private string _apiDraft = string.Empty;
    private string _intervalDraft = "60";
    private bool _snmpEnabled;
    private bool _settingsBusy;
    private bool _settingsSeeded;
    private string _scanEveryText = string.Empty;
    private System.Windows.Media.Brush _stateBrush = System.Windows.Media.Brushes.Gray;
    private System.Windows.Media.Brush _stateInk = System.Windows.Media.Brushes.White;
    private System.Windows.Media.Brush _serviceBrush = System.Windows.Media.Brushes.Transparent;
    private System.Windows.Media.Brush _serviceInk = System.Windows.Media.Brushes.White;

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

    /// <summary>True only when Windows says the service is running.</summary>
    public bool ServiceRunning { get => _serviceRunning; private set => Set(ref _serviceRunning, value); }

    /// <summary>The service exists on this machine, so Start/Stop is a thing that can work.</summary>
    public bool ServiceInstalled { get => _serviceInstalled; private set => Set(ref _serviceInstalled, value); }

    public bool ServiceBusy
    {
        get => _serviceBusy;
        set
        {
            if (Set(ref _serviceBusy, value))
            {
                OnPropertyChanged(nameof(StartLabel));
                OnPropertyChanged(nameof(StopLabel));
                OnPropertyChanged(nameof(ServiceActionEnabled));
            }
        }
    }

    /// <summary>The opposite of ServiceRunning, for the banner that only exists while it is stopped.</summary>
    public bool ServiceStopped => !ServiceRunning;

    /// <summary>What the button that starts the service says it will do next.</summary>
    public string StartLabel => ServiceBusy ? "Asking Windows..." : "Start the service";

    /// <summary>What the button that stops the service says it will do next.</summary>
    public string StopLabel => ServiceBusy ? "Asking Windows..." : "Stop the service";

    /// <summary>
    /// The one sentence a stopped agent earns, in the banner and in the rail. A person who
    /// reads "stopped" as "the program is broken" needs to be told what is not happening and
    /// what to press, not only the word.
    /// </summary>
    public string StoppedText { get => _stoppedText; private set => Set(ref _stoppedText, value); }

    public bool ServiceActionEnabled => !ServiceBusy && ServiceInstalled;

    /// <summary>The sentence the last Start/Stop produced, kept on screen so it is not a dialog nobody can reread.</summary>
    public string Note { get => _note; private set => Set(ref _note, value); }

    /// <summary>
    /// When the numbers below came from. Empty while the service is running, because then they
    /// are current; a sentence when it is not, because then they are the last thing it said.
    /// </summary>
    public string ReportText { get => _reportText; private set => Set(ref _reportText, value); }

    /// <summary>The address as it is being typed, not as it is saved.</summary>
    public string ApiDraft { get => _apiDraft; set => Set(ref _apiDraft, value); }

    /// <summary>The scan interval as it is being typed.</summary>
    public string IntervalDraft { get => _intervalDraft; set => Set(ref _intervalDraft, value); }

    public bool SnmpEnabled { get => _snmpEnabled; set => Set(ref _snmpEnabled, value); }

    public bool SettingsBusy
    {
        get => _settingsBusy;
        set
        {
            if (Set(ref _settingsBusy, value))
            {
                OnPropertyChanged(nameof(SettingsEnabled));
            }
        }
    }

    public bool SettingsEnabled => !SettingsBusy;

    /// <summary>"every 60 min", shown beside the ranges so the interval is not a file to go and read.</summary>
    public string ScanEveryText { get => _scanEveryText; private set => Set(ref _scanEveryText, value); }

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

    public bool ScanBusy
    {
        get => _scanBusy;
        private set
        {
            if (Set(ref _scanBusy, value))
            {
                OnPropertyChanged(nameof(ScanEnabled));
            }
        }
    }

    /// <summary>True between pressing Scan now and the service answering.</summary>
    public bool ScanRequesting
    {
        get => _scanRequesting;
        set
        {
            if (Set(ref _scanRequesting, value))
            {
                OnPropertyChanged(nameof(ScanEnabled));
            }
        }
    }

    /// <summary>Scanning needs a running service to ask, so the button says so by being disabled.</summary>
    public bool ScanEnabled => ServiceRunning && !ScanBusy && !ScanRequesting;

    public System.Windows.Media.Brush StateBrush { get => _stateBrush; private set => Set(ref _stateBrush, value); }

    public System.Windows.Media.Brush StateInk { get => _stateInk; private set => Set(ref _stateInk, value); }

    /// <summary>The rail's service pill: green when it runs, amber when it does not.</summary>
    public System.Windows.Media.Brush ServiceBrush { get => _serviceBrush; private set => Set(ref _serviceBrush, value); }

    public System.Windows.Media.Brush ServiceInk { get => _serviceInk; private set => Set(ref _serviceInk, value); }

    /// <summary>Keeps the last sentence a button produced on screen.</summary>
    public void Report(string sentence) => Note = sentence;

    /// <summary>Reads the files and Windows state. Cheap enough to run on a five-second timer.</summary>
    public void Refresh()
    {
        var status = ConnectorStatus.Read(_dataDirectory);
        var lastScan = LastScan.Read(_dataDirectory);
        var service = ReadServiceState();

        ServiceText = service.Text;
        ServiceRunning = service.Running;
        ServiceInstalled = service.Installed;
        ServiceBrush = Resource(service.Running ? "SuccessSoftBrush" : "WarningSoftBrush");
        ServiceInk = Resource(service.Running ? "SuccessBrush" : "WarningBrush");
        OnPropertyChanged(nameof(ServiceStopped));
        OnPropertyChanged(nameof(StartLabel));
        OnPropertyChanged(nameof(StopLabel));
        OnPropertyChanged(nameof(ServiceActionEnabled));
        OnPropertyChanged(nameof(ScanEnabled));

        var asOf = status is null ? "never" : status.UpdatedAt.ToLocalTime().ToString("HH:mm");

        if (status is null)
        {
            SpoolText = "Nothing has been reported yet.";
        }
        else
        {
            SpoolText = status.SpoolDepth == 0
                ? "Nothing waiting to be sent."
                : $"{status.SpoolDepth} item{(status.SpoolDepth == 1 ? string.Empty : "s")} waiting to be sent.";

            ApiText = status.ApiBaseUrl ?? "unknown";
        }

        // A stopped service writes nothing, so the file it left behind is the last word it had
        // rather than the state now. Saying which one it is stops "9 items waiting" from reading
        // as something that is happening while nothing is running.
        StoppedText = status is null
            ? "Nothing is being scanned or sent. Start the agent and it will enrol, scan and send on its own."
            : $"It last reported {ConnectorState.Describe(status.State)} at {asOf} and has done nothing since. Nothing is scanned or sent until it runs again.";

        // The state pill is the last thing the agent said, not a claim about right now. Saying
        // when it said it is what stops "the last pass failed" from reading as "the service is
        // dead" while Windows says the service is running.
        ReportText = status is null
            ? "The agent has not written a report yet."
            : service.Running
                ? $"Last report {asOf}."
                : $"The service is not running. These are the numbers from its last report at {asOf}.";

        if (!service.Installed)
        {
            SetState("the service is not installed", "warning", ServiceCommands.NotInstalled);
        }
        else if (!service.Running)
        {
            SetState(
                "the service is not running",
                "warning",
                status is null
                    ? "Nothing is scanned or sent until it runs. Start it with the button in the rail."
                    : $"It last reported {ConnectorState.Describe(status.State)} at {asOf}. Nothing is scanned or sent until it runs again.");
        }
        else if (status is null)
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
        }

        var interval = SettingsWriter.ReadScanIntervalMinutes();
        ScanEveryText = interval is null ? string.Empty : $"every {interval} min";

        SiteText = (lastScan?.Subnets.Count > 0 ? string.Join(", ", lastScan.Subnets) : "no ranges reported yet") +
                   (ScanEveryText.Length > 0 ? $"  ·  {ScanEveryText}" : string.Empty);

        // The form is filled from what is on disk once, so a refresh every five seconds cannot
        // overwrite what somebody is in the middle of typing.
        if (!_settingsSeeded)
        {
            _settingsSeeded = true;
            ApiDraft = ReadConfiguredApiAddress() ?? string.Empty;
            IntervalDraft = (interval ?? 60).ToString();
            SnmpEnabled = File.Exists(Path.Combine(SettingsWriter.DataDirectory, "snmp.json"));
        }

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

            var deviceStatus = status?.State == "scanning" ? "Scanning"
                : (status?.SpoolDepth ?? 0) > 0 ? "Queued"
                : "Reported";

            var rows = lastScan.Devices
                .Select(device => new DeviceRow(
                    device.Address,
                    device.Mac ?? "-",
                    device.DisplayName,
                    device.FoundBy,
                    device.AnsweredIcmp ? "yes" : "no",
                    deviceStatus))
                .ToList();

            Devices.Clear();
            foreach (var row in rows)
            {
                row.PropertyChanged += (_, args) =>
                {
                    if (args.PropertyName == nameof(DeviceRow.Selected))
                    {
                        OnPropertyChanged(nameof(SelectedCount));
                        OnPropertyChanged(nameof(HasSelection));
                    }
                };
                Devices.Add(row);
            }

            HasDevices = rows.Count > 0;
            OnPropertyChanged(nameof(SelectedCount));
            OnPropertyChanged(nameof(HasSelection));
            EmptyText = "The scan found nothing on these ranges. Every address was probed; none answered a ping and none was in this machine's ARP cache. " +
                        "A device that blocks ICMP and is not in the ARP cache cannot be found at all.";
        }

        ScanBusy = status?.State == "scanning";
        OnPropertyChanged(nameof(ShowEmpty));

        // The event log is the expensive part of a refresh: reading the whole Application log
        // every five seconds on the UI thread is what made the window feel like the machine had
        // hung. It is read from the newest entry backwards, off the UI thread, at most twice a
        // minute, and everything else on this screen stays on the five-second cadence.
        if (DateTimeOffset.UtcNow - _logReadAt > TimeSpan.FromSeconds(30) && !_logReading)
        {
            _logReading = true;

            _ = Task.Run(() =>
            {
                var text = ReadLog();

                System.Windows.Application.Current?.Dispatcher.Invoke(() =>
                {
                    LogText = text;
                    _logReadAt = DateTimeOffset.UtcNow;
                    _logReading = false;
                });
            });
        }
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

    /// <summary>
    /// The address the machine is configured to use, from the file the service reads last.
    /// The status file carries it too, but only after a run; this is what the form shows before
    /// the agent has ever reported.
    /// </summary>
    private static string? ReadConfiguredApiAddress()
    {
        try
        {
            var json = SettingsWriter.ReadExistingSettings();
            if (json is null)
            {
                return null;
            }

            using var document = System.Text.Json.JsonDocument.Parse(json);
            return document.RootElement.TryGetProperty("Connector", out var connector) &&
                   connector.TryGetProperty("ApiBaseUrl", out var address)
                ? address.GetString()
                : null;
        }
        catch (Exception exception) when (exception is System.Text.Json.JsonException or IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static ServiceState ReadServiceState()
    {
        try
        {
            using var service = new ServiceController(ServiceCommands.ServiceName);

            var status = service.Status;
            var text = status switch
            {
                ServiceControllerStatus.Running => "running",
                ServiceControllerStatus.StartPending => "starting",
                ServiceControllerStatus.StopPending => "stopping",
                ServiceControllerStatus.Stopped => "stopped",
                ServiceControllerStatus.Paused => "paused",
                _ => status.ToString().ToLowerInvariant(),
            };

            return new ServiceState(text, status == ServiceControllerStatus.Running, Installed: true);
        }
        catch (InvalidOperationException)
        {
            // Not installed at all, which is a different sentence from stopped.
            return new ServiceState("not installed", Running: false, Installed: false);
        }
        catch (Exception exception) when (exception is System.ComponentModel.Win32Exception or UnauthorizedAccessException)
        {
            // Windows would not tell this account what the service is doing. Not "running":
            // nothing on this screen may claim the agent is alive when it is not known to be.
            return new ServiceState("state not readable", Running: false, Installed: true);
        }
    }

    public int SelectedCount => Devices.Count(device => device.Selected);

    public void SelectAll(bool selected)
    {
        foreach (var device in Devices)
        {
            device.Selected = selected;
        }

        OnPropertyChanged(nameof(SelectedCount));
        OnPropertyChanged(nameof(HasSelection));
    }

    public bool HasSelection => SelectedCount > 0;

    public string ExportSelectedCsv(string path)
    {
        var selected = Devices.Where(device => device.Selected).ToList();
        if (selected.Count == 0)
        {
            return "No devices selected.";
        }

        var lines = new List<string> { "Address,MAC,Name,FoundBy,ICMP,Status" };
        foreach (var device in selected)
        {
            lines.Add(string.Join(",",
                Csv(device.Address), Csv(device.Mac), Csv(device.Name),
                Csv(device.FoundBy), Csv(device.Icmp), Csv(device.Status)));
        }

        File.WriteAllText(path, string.Join(Environment.NewLine, lines), System.Text.Encoding.UTF8);
        return $"Exported {selected.Count} device(s).";
    }

    private static string Csv(string value)
    {
        if (value.Contains(',', StringComparison.Ordinal) || value.Contains('"', StringComparison.Ordinal) ||
            value.Contains('\n', StringComparison.Ordinal) || value.Contains('\r', StringComparison.Ordinal))
        {
            return "\"" + value.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
        }

        return value;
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
            var entries = log.Entries;
            var lines = new List<string>();

            // Newest first, and stop at forty. Enumerating the collection from the start reads
            // and formats every entry in the log - thousands of them on a busy machine - which
            // is a lot of work to show forty lines.
            for (var index = entries.Count - 1; index >= 0 && lines.Count < 40; index--)
            {
                var entry = entries[index];

                if (!string.Equals(entry.Source, "TechMap Connector", StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                lines.Add($"{entry.TimeGenerated:HH:mm:ss}  {Level(entry.EntryType)}  {entry.Message.Trim()}");
            }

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

            using var writer = new StreamWriter(client, System.Text.Encoding.UTF8, 1024, leaveOpen: true) { AutoFlush = true };
            using var reader = new StreamReader(client, System.Text.Encoding.UTF8, detectEncodingFromByteOrderMarks: false, bufferSize: 1024, leaveOpen: true);

            await writer.WriteLineAsync(ControlPipe.ScanVerb);
            var reply = await reader.ReadLineAsync();

            return reply ?? "the service closed the connection without answering";
        }
        catch (System.TimeoutException)
        {
            return "The service is not running, so nothing can scan. Start it with the button in the rail, then press Scan now.";
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception or ObjectDisposedException)
        {
            return $"the service could not be reached: {exception.Message}";
        }
    }

    private bool Set<T>(ref T field, T value, [CallerMemberName] string? name = null)
    {
        if (EqualityComparer<T>.Default.Equals(field, value))
        {
            return false;
        }

        field = value;
        OnPropertyChanged(name);
        return true;
    }

    private void OnPropertyChanged(string? name) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}
