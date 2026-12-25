using System.Windows;
using TechMap.Connector.Core.Control;

namespace TechMap.Connector.Ui;

/// <summary>
/// Two ways in. A double-click opens the window. The window's own Start/Stop button starts a
/// second, short-lived copy of this same program with <c>--service start</c> or
/// <c>--service stop</c>, which Windows runs elevated: that copy shows no window, changes the
/// service, and exits with 0 or 1. Doing it this way keeps the visible window unelevated.
/// </summary>
public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        if (ServiceCommands.Parse(e.Args) is { } command)
        {
            Shutdown(ServiceControl.RunWithoutWindow(command));
            return;
        }

        // The elevated half of Save in the settings form: no window, one write, one exit code.
        if (e.Args.Length >= 2 && string.Equals(e.Args[0], "--apply-settings", StringComparison.OrdinalIgnoreCase))
        {
            Shutdown(SettingsWriter.ApplyHeadless(e.Args[1]));
            return;
        }

        base.OnStartup(e);

        MainWindow = new MainWindow();
        MainWindow.Show();
    }
}
