using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Threading;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Control;
using TechMap.Connector.Core.Diagnostics;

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

    private void OnScanNow(object sender, RoutedEventArgs e)
    {
        if (!_view.ScanEnabled)
        {
            return;
        }

        var window = new ScanWindow { Owner = this };
        window.ShowDialog();
        _view.Refresh();
    }

    private async void OnExportToWeb(object sender, RoutedEventArgs e)
    {
        var lastScan = TechMap.Connector.Core.Diagnostics.LastScan.Read(SettingsWriter.DataDirectory);
        if (lastScan is null)
        {
            MessageBox.Show(this, "لا يوجد فحص بعد. اعمل Scan أولاً ثم صدّر للويب.", "TechMap Connector",
                MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }

        ExportWebButton.IsEnabled = false;
        ExportWebButton.Content = "Exporting...";
        try
        {
            var reply = await _view.ScanNowAsync();
            if (reply.StartsWith("OK", StringComparison.OrdinalIgnoreCase) || reply.StartsWith("BUSY", StringComparison.OrdinalIgnoreCase))
            {
                MessageBox.Show(this,
                    "تم بدء الإرسال للويب (Scan + send). تابع الحالة من شاشة Scan أو حالة الـ connector.",
                    "TechMap Connector", MessageBoxButton.OK, MessageBoxImage.Information);
            }
            else
            {
                MessageBox.Show(this, reply, "TechMap Connector", MessageBoxButton.OK, MessageBoxImage.Warning);
            }
            _view.Refresh();
        }
        finally
        {
            ExportWebButton.IsEnabled = true;
            ExportWebButton.Content = "Export to web";
        }
    }

    private void OnSelectAllDevices(object sender, RoutedEventArgs e)
    {
        var allSelected = _view.Devices.Count > 0 && _view.Devices.All(device => device.Selected);
        _view.SelectAll(!allSelected);
    }

    private void OnExportSelected(object sender, RoutedEventArgs e)
    {
        var selectedCount = _view.Devices.Count(device => device.Selected);
        if (selectedCount == 0)
        {
            MessageBox.Show(this, "Select one or more devices first.", "TechMap Connector", MessageBoxButton.OK, MessageBoxImage.Information);
            return;
        }

        var dialog = new Microsoft.Win32.SaveFileDialog
        {
            FileName = $"techmap-devices-{DateTime.Now:yyyyMMdd-HHmm}.csv",
            Filter = "CSV files (*.csv)|*.csv|All files (*.*)|*.*",
            DefaultExt = ".csv",
        };

        if (dialog.ShowDialog(this) != true)
        {
            return;
        }

        var message = _view.ExportSelectedCsv(dialog.FileName);
        MessageBox.Show(this, message, "TechMap Connector", MessageBoxButton.OK, MessageBoxImage.Information);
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
