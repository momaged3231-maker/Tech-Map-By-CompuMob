using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Threading;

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
        DataContext = _view;

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
        _timer.Tick += (_, _) => _view.Refresh();
        _timer.Start();

        Loaded += (_, _) => _view.Refresh();
    }

    private void OnRefresh(object sender, RoutedEventArgs e) => _view.Refresh();

    private async void OnScanNow(object sender, RoutedEventArgs e)
    {
        ScanButton.IsEnabled = false;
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
            // The button comes back after a moment either way: a scan can take minutes, and a
            // disabled button for that long reads as a frozen window.
            await Task.Delay(TimeSpan.FromSeconds(3));
            ScanButton.Content = "Scan now";
            ScanButton.IsEnabled = true;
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
