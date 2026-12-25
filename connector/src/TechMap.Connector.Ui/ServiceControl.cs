using System.ComponentModel;
using System.Diagnostics;
using System.Security.Principal;
using System.ServiceProcess;
using TechMap.Connector.Core.Control;

namespace TechMap.Connector.Ui;

/// <summary>
/// The one place the window touches Windows itself.
///
/// The window runs unelevated. When the person asks it to start or stop the service, one of two
/// things happens:
///
///  - the window is already elevated (someone opened it as administrator), and it does the
///    change itself; or
///  - it is not, and it starts one short-lived copy of itself with a single argument. Windows
///    shows its own permission prompt for that copy, the copy changes the service and exits,
///    and the window the person is looking at never gains administrator rights.
///
/// The second path is the normal one. Elevating the whole window would mean a UI that reads two
/// files and paints a table running with the right to change anything on the machine, for the
/// sake of one button.
/// </summary>
public static class ServiceControl
{
    /// <summary>ERROR_CANCELLED: the person answered no to the Windows permission prompt.</summary>
    private const int Cancelled = 1223;

    /// <summary>How long to wait for Windows to finish a start or a stop before saying it is slow.</summary>
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(30);

    public static bool IsElevated
    {
        get
        {
            try
            {
                using var identity = WindowsIdentity.GetCurrent();
                return new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator);
            }
            catch (Exception exception) when (exception is UnauthorizedAccessException or InvalidOperationException)
            {
                return false;
            }
        }
    }

    /// <summary>
    /// Asks Windows to change the service, and answers with the sentence the window shows.
    /// It never throws: a button that does nothing and says nothing is the failure this avoids.
    /// </summary>
    public static async Task<string> ChangeAsync(ServiceCommand command)
    {
        if (IsElevated)
        {
            return await Task.Run(() => Apply(command));
        }

        return await RelaunchElevatedAsync(command);
    }

    /// <summary>
    /// The elevated half. It runs with no window, does exactly one thing and returns an exit
    /// code: 0 for done, 1 for Windows refused. The window turns that into a sentence.
    /// </summary>
    public static int RunWithoutWindow(ServiceCommand command) => Apply(command) == string.Empty ? 0 : 1;

    private static async Task<string> RelaunchElevatedAsync(ServiceCommand command)
    {
        var path = Environment.ProcessPath;

        if (string.IsNullOrEmpty(path))
        {
            return ServiceCommands.Refused(command, "this program could not find its own file to start elevated.");
        }

        try
        {
            using var elevated = Process.Start(new ProcessStartInfo(path)
            {
                UseShellExecute = true,
                Verb = "runas",
                Arguments = ServiceCommands.ArgumentFor(command),
            });

            if (elevated is null)
            {
                return ServiceCommands.Refused(command, "Windows did not start the elevated step.");
            }

            await elevated.WaitForExitAsync();

            return elevated.ExitCode == 0
                ? ServiceCommands.Done(command)
                : ServiceCommands.Refused(command, "the elevated step ended without changing the service.");
        }
        catch (Win32Exception exception) when (exception.NativeErrorCode == Cancelled)
        {
            return ServiceCommands.Declined;
        }
        catch (Exception exception) when (exception is Win32Exception or InvalidOperationException or NotSupportedException)
        {
            return ServiceCommands.Refused(command, exception.Message);
        }
    }

    /// <summary>
    /// Changes the service in this process. Returns an empty string when Windows accepted it,
    /// and the sentence to show when it did not.
    /// </summary>
    private static string Apply(ServiceCommand command)
    {
        try
        {
            using var service = new ServiceController(ServiceCommands.ServiceName);

            var status = service.Status;
            var start = command == ServiceCommand.Start;

            if (start && status == ServiceControllerStatus.Running)
            {
                return string.Empty;
            }

            if (!start && status == ServiceControllerStatus.Stopped)
            {
                return string.Empty;
            }

            if (start)
            {
                service.Start();
                service.WaitForStatus(ServiceControllerStatus.Running, Patience);
            }
            else
            {
                service.Stop();
                service.WaitForStatus(ServiceControllerStatus.Stopped, Patience);
            }

            return string.Empty;
        }
        catch (InvalidOperationException)
        {
            // ServiceController throws this when the service is not installed at all.
            return ServiceCommands.NotInstalled;
        }
        catch (System.ServiceProcess.TimeoutException)
        {
            return ServiceCommands.Refused(command, "Windows accepted the request but did not finish it within 30 seconds. Check the rail in a moment.");
        }
        catch (Exception exception) when (exception is Win32Exception or UnauthorizedAccessException)
        {
            return ServiceCommands.Refused(command, exception.Message);
        }
    }
}
