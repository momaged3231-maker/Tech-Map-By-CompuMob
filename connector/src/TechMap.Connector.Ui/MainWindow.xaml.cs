using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Threading;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Control;

namespace TechMap.Connector.Ui;

/// <summary>
/// The connector window.
///
/// It holds no state of its own: everything on screen is read from the two files the service
/// writes and from Windows, every five seconds, so the window can be closed and reopened
/// without changing anything and it can never show a stale claim it invented.
/// </summary>
public partial class MainWindow : Window
{
    private static readonly string DataDirectory =
        Environment.ExpandEnvironmentVariables(@"%ProgramData%\TechMap\Connector");

    private readonly MainViewModel _view = new(DataDirectory);
    private readonly DispatcherTimer _timer;

    public MainWindow()
    {
        InitializeComponent();
        FitToScreen();
        DataContext = _view;

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
        _timer.Tick += (_, _) => _view.Refresh();
        _timer.Start();

        Loaded += (_, _) => _view.Refresh();
    }

    /// <summary>
    /// The window is laid out in device-independent units, so on a laptop at 150% its default
    /// size is wider and taller than the screen in pixels. Clamping it to the work area is what
    /// stops it opening half off-screen with its buttons unreachable - and the minimum size has
    /// to come down with it, or the window cannot be made to fit at all.
    /// </summary>
    private void FitToScreen()
    {
        var area = SystemParameters.WorkArea;

        if (area.Width <= 0 || area.Height <= 0)
        {
            return;
        }

        MinWidth = Math.Min(MinWidth, area.Width);
        MinHeight = Math.Min(MinHeight, area.Height);
        MaxWidth = area.Width;
        MaxHeight = area.Height;
        Width = Math.Min(Width, area.Width);
        Height = Math.Min(Height, area.Height);
    }

    private void OnRefresh(object sender, RoutedEventArgs e) => _view.Refresh();

    /// <summary>
    /// Save the settings form. Validation happens in Core, the write happens in an elevated
    /// copy, and whatever comes back is a sentence for the person: what was wrong with the form,
    /// that Windows refused, or that it saved and the service needs a restart.
    /// </summary>
    private async void OnSaveSettings(object sender, RoutedEventArgs e)
    {
        _view.SettingsBusy = true;
        SaveSettingsButton.Content = "Saving...";

        try
        {
            var minutes = int.TryParse(_view.IntervalDraft, out var parsed) ? parsed : 0;
            var community = CommunityBox.Password;

            var draft = new ConnectorSettingsDraft(
                _view.ApiDraft,
                minutes,
                _view.SnmpEnabled,
                // An empty box on a machine that already has a string means "keep the one you
                // have", so the protected value is carried over rather than overwritten.
                _view.SnmpEnabled
                    ? (string.IsNullOrEmpty(community) ? ReadExistingProtectedCommunity() : SettingsWriter.ProtectCommunity(community))
                    : null);

            var sentence = await SettingsWriter.SaveAsync(draft);

            _view.Report(sentence);
            CommunityBox.Clear();
            _view.Refresh();
        }
        finally
        {
            SaveSettingsButton.Content = "Save settings";
            _view.SettingsBusy = false;
        }
    }

    /// <summary>The community string already on this machine, still protected, or null.</summary>
    private static string? ReadExistingProtectedCommunity()
    {
        try
        {
            var path = Path.Combine(SettingsWriter.DataDirectory, "snmp.json");
            if (!File.Exists(path))
            {
                return null;
            }

            using var document = System.Text.Json.JsonDocument.Parse(File.ReadAllText(path));
            return document.RootElement.TryGetProperty("communityProtected", out var value) ? value.GetString() : null;
        }
        catch (Exception exception) when (exception is IOException or System.Text.Json.JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>
    /// Start or stop the service. Windows asks for permission on a copy of this program that
    /// does only this, so the window the person is looking at stays unelevated.
    /// </summary>
    private async void OnChangeService(object sender, RoutedEventArgs e)
    {
        var command = _view.ServiceRunning ? ServiceCommand.Stop : ServiceCommand.Start;

        _view.ServiceBusy = true;

        try
        {
            var sentence = await ServiceControl.ChangeAsync(command);

            _view.Refresh();
            _view.Report(sentence);
        }
        finally
        {
            _view.ServiceBusy = false;
            _view.Refresh();
        }
    }

    private async void OnScanNow(object sender, RoutedEventArgs e)
    {
        // Whether the button can be pressed is the view's decision, not this handler's: it is
        // disabled while the request is in flight and while a scan is running, and the rail
        // says which of those it is.
        _view.ScanRequesting = true;
        ScanButton.Content = "Asking the service...";

        try
        {
            var reply = await _view.ScanNowAsync();
            ScanButton.Content = reply.StartsWith("OK", StringComparison.OrdinalIgnoreCase)
                ? "Scanning..."
                : "Scan now";

            if (!reply.StartsWith("OK", StringComparison.OrdinalIgnoreCase))
            {
                MessageBox.Show(
                    this,
                    reply,
                    "TechMap Connector",
                    MessageBoxButton.OK,
                    MessageBoxImage.Information);
            }

            _view.Refresh();
        }
        finally
        {
            _view.ScanRequesting = false;

            // The label comes back after a moment either way: a scan can take minutes, and a
            // button stuck on "Scanning..." for that long reads as a frozen window.
            await Task.Delay(TimeSpan.FromSeconds(3));
            ScanButton.Content = "Scan now";
        }
    }

    private void OnOpenPanel(object sender, RoutedEventArgs e) => Open("https://tech-map-by-compumob-production.up.railway.app/sites");

    private void OnOpenDataFolder(object sender, RoutedEventArgs e)
    {
        try
        {
            Directory.CreateDirectory(DataDirectory);
            Process.Start(new ProcessStartInfo(DataDirectory) { UseShellExecute = true });
        }
        catch (Exception exception) when (exception is System.ComponentModel.Win32Exception or IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, exception.Message, "TechMap Connector", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private void Open(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch (Exception exception) when (exception is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            MessageBox.Show(this, exception.Message, "TechMap Connector", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }
}
