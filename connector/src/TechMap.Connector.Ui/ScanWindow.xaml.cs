using System.IO;
using System.Windows;
using System.Windows.Threading;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Control;
using TechMap.Connector.Core.Diagnostics;

namespace TechMap.Connector.Ui;

public partial class ScanWindow : Window
{
    private readonly DispatcherTimer _timer;
    private readonly string _dataDirectory;
    private DateTimeOffset? _startedAt;
    private bool _sawScanning;

    public ScanWindow()
    {
        InitializeComponent();
        _dataDirectory = SettingsWriter.DataDirectory;
        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += (_, _) => RefreshState();
        Loaded += OnLoaded;
        Closed += (_, _) => _timer.Stop();
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        Append("Requesting scan from service...");
        var reply = await RequestScanAsync();
        Append($"> {reply}");
        if (!reply.StartsWith("OK", StringComparison.OrdinalIgnoreCase) &&
            !reply.StartsWith("BUSY", StringComparison.OrdinalIgnoreCase))
        {
            Subtitle.Text = "Scan could not start.";
            ProgressLabel.Text = reply;
            Bar.IsIndeterminate = false;
            StateText.Text = "error";
            return;
        }

        _startedAt = DateTimeOffset.Now;
        Subtitle.Text = "Scan is running. This screen updates live.";
        _timer.Start();
        RefreshState();
    }

    private async Task<string> RequestScanAsync()
    {
        try
        {
            using var client = new System.IO.Pipes.NamedPipeClientStream(".", ControlPipe.Name, System.IO.Pipes.PipeDirection.InOut, System.IO.Pipes.PipeOptions.Asynchronous);
            await client.ConnectAsync(3000);
            using var writer = new StreamWriter(client, System.Text.Encoding.UTF8, 1024, leaveOpen: true) { AutoFlush = true };
            using var reader = new StreamReader(client, System.Text.Encoding.UTF8, detectEncodingFromByteOrderMarks: false, bufferSize: 1024, leaveOpen: true);
            await writer.WriteLineAsync(ControlPipe.ScanVerb);
            return await reader.ReadLineAsync() ?? "the service closed the connection without answering";
        }
        catch (Exception ex) when (ex is TimeoutException or IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception or ObjectDisposedException)
        {
            return $"the service could not be reached: {ex.Message}";
        }
    }

    private void RefreshState()
    {
        var status = ConnectorStatus.Read(_dataDirectory);
        var lastScan = LastScan.Read(_dataDirectory);

        var state = status?.State ?? "unknown";
        StateText.Text = state;
        if (string.Equals(state, "scanning", StringComparison.OrdinalIgnoreCase)) _sawScanning = true;

        if (lastScan is not null)
        {
            ProbedText.Text = lastScan.HostsProbed.ToString("N0");
            RespondingText.Text = lastScan.HostsResponding.ToString("N0");
            FoundText.Text = lastScan.DevicesIdentified.ToString("N0");
        }

        var elapsed = _startedAt.HasValue ? DateTimeOffset.Now - _startedAt.Value : TimeSpan.Zero;
        var pct = EstimateProgress(state, elapsed, lastScan);
        Bar.IsIndeterminate = pct is null;
        if (pct is not null)
        {
            Bar.Value = Math.Max(0, Math.Min(100, pct.Value));
        }

        ProgressLabel.Text = state switch
        {
            "scanning" => $"Scanning... elapsed {elapsed:mm\\:ss}",
            "idle" when _sawScanning => "Scan completed.",
            "no-consent" => "No consent/range configured on the server for this site.",
            "waiting-enrollment" => "Connector is not enrolled yet.",
            "auth-failed" => "Authentication failed.",
            _ => $"State: {state} (elapsed {elapsed:mm\\:ss})"
        };

        AppendStatusLine(status, lastScan);

        if (_sawScanning && !string.Equals(state, "scanning", StringComparison.OrdinalIgnoreCase))
        {
            _timer.Stop();
            Bar.IsIndeterminate = false;
            Bar.Value = 100;
            Subtitle.Text = state == "idle" ? "Scan finished and results were sent to web." : $"Scan ended with state: {state}.";
            AppendSummary(lastScan);
        }
    }

    private double? EstimateProgress(string state, TimeSpan elapsed, LastScan? lastScan)
    {
        if (!string.Equals(state, "scanning", StringComparison.OrdinalIgnoreCase))
        {
            return _sawScanning ? 100 : null;
        }

        // Service doesn't expose per-host progress; show an honest time-based estimate.
        // Typical /24 scan is ~2-4 minutes in this environment.
        var estimate = TimeSpan.FromMinutes(3);
        var pct = elapsed.TotalSeconds / estimate.TotalSeconds * 100.0;
        if (pct > 95) pct = 95; // don't claim 100% until actually finished
        return pct;
    }

    private string _lastLine = string.Empty;
    private void AppendStatusLine(ConnectorStatus? status, LastScan? lastScan)
    {
        var line = $"[{DateTime.Now:HH:mm:ss}] state={status?.State ?? "-"} lastRunAt={status?.LastRunAt?.ToLocalTime():HH:mm:ss} spool={status?.SpoolDepth ?? 0}";
        if (lastScan is not null)
        {
            line += $" lastScan={lastScan.FinishedAt.ToLocalTime():HH:mm:ss} found={lastScan.DevicesIdentified} probed={lastScan.HostsProbed}";
        }
        if (line == _lastLine) return;
        _lastLine = line;
        Append(line);
    }

    private void AppendSummary(LastScan? lastScan)
    {
        if (lastScan is null) return;
        Append("---- Scan summary ----");
        Append($"Started:   {lastScan.StartedAt.ToLocalTime()}");
        Append($"Finished:  {lastScan.FinishedAt.ToLocalTime()}");
        Append($"Subnets:   {string.Join(", ", lastScan.Subnets)}");
        Append($"Probed:    {lastScan.HostsProbed}");
        Append($"Responding:{lastScan.HostsResponding}");
        Append($"Found:     {lastScan.DevicesIdentified}");
        Append($"Errors:    {lastScan.Errors}");
        Append("Devices:");
        foreach (var d in lastScan.Devices)
        {
            Append($" - {d.Address} | {d.Mac ?? "-"} | {d.DisplayName} | {d.FoundBy} | icmp={(d.AnsweredIcmp ? "yes" : "no")}");
        }
        Append("----------------------");
    }

    private void Append(string text)
    {
        LogBox.AppendText(text + Environment.NewLine);
        LogBox.ScrollToEnd();
    }

    private void OnClose(object sender, RoutedEventArgs e) => Close();
}
