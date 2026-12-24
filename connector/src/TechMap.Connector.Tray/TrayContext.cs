using System.Diagnostics;
using System.Text.Json;
using TechMap.Connector.Core.Api;

namespace TechMap.Connector.Tray;

/// <summary>
/// The tray icon: what the connector is doing, in one glance.
///
/// It reads the service's status file and nothing else. It holds no token, makes no network
/// call and cannot start a scan on its own - "Scan now" asks the server, which is the only
/// thing that knows whether the site has consent.
/// </summary>
public sealed class TrayContext : ApplicationContext
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly NotifyIcon _icon;
    private readonly System.Windows.Forms.Timer _timer;
    private readonly string _dataDirectory;

    public TrayContext()
    {
        _dataDirectory = Path.Combine(
            Environment.ExpandEnvironmentVariables(@"%ProgramData%\TechMap\Connector"));

        var menu = new ContextMenuStrip();

        // Enrolling is the tray's job, not the installer's: the person is standing at the machine
        // with the code in hand, and the installer stays non-interactive beyond a path and an
        // account. The command asks for the code itself, so the code never passes through here.
        menu.Items.Add("Enrol this machine...", null, (_, _) => StartEnroll());
        menu.Items.Add("Open the connector panel", null, (_, _) => OpenPanel());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Exit the tray (the service keeps running)", null, (_, _) => ExitThread());

        _icon = new NotifyIcon
        {
            Icon = SystemIcons.Application,
            Visible = true,
            Text = "TechMap Connector",
            ContextMenuStrip = menu,
        };

        _timer = new System.Windows.Forms.Timer { Interval = 15_000 };
        _timer.Tick += (_, _) => Refresh();
        _timer.Start();
        Refresh();
    }

    private void Refresh()
    {
        var snapshot = Read();
        if (snapshot is null)
        {
            _icon.Text = Truncate(Enrolled()
                ? "TechMap Connector: the service has not reported yet"
                : "TechMap Connector: not enrolled - right-click and choose Enrol this machine");
            return;
        }

        // A failed enrollment is the one state where the reason matters more than the state:
        // "not-enrolled" alone sends a technician to the wrong place.
        if (string.Equals(snapshot.State, "not-enrolled", StringComparison.OrdinalIgnoreCase))
        {
            _icon.Text = Truncate($"TechMap Connector: {EnrollOutcome.DescribeShort(snapshot.Code)}");
            return;
        }

        var offline = snapshot.SpoolDepth > 0
            ? $", {snapshot.SpoolDepth} waiting{(snapshot.OldestSpooledAt is null ? "" : $" since {snapshot.OldestSpooledAt:ddd HH:mm}")}"
            : string.Empty;

        // The text is what a technician reads at a customer site: state, and whether anything is
        // waiting to be sent. A code is appended only when there is one, because a code with no
        // explanation is noise.
        _icon.Text = Truncate($"TechMap Connector: {Describe(snapshot.State)}{offline}");
    }

    private static string Describe(string state) => state switch
    {
        "enrolled" => "enrolled, no run yet",
        "scanning" => "scanning now",
        "no-consent" => "not allowed to scan this site",
        "stopped" => "stopped: needs attention",
        _ => "idle",
    };

    /// <summary>Whether a token has ever been written here; the tray only looks, never reads it.</summary>
    private bool Enrolled() => File.Exists(Path.Combine(_dataDirectory, "token.dat"));

    /// <summary>
    /// Runs the enroll command in its own console window, so the technician can type the code
    /// into it. The tray does not run it hidden: an enrollment that fails silently is worse than
    /// one that shows its reason in a window that stays open.
    /// </summary>
    private static void StartEnroll()
    {
        var exe = Path.Combine(AppContext.BaseDirectory, "TechMap.Connector.Service.exe");
        if (!File.Exists(exe))
        {
            MessageBox.Show(
                $"The connector's command line was not found next to the tray ({exe}). Reinstall the connector.",
                "TechMap Connector",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
            return;
        }

        // Which server, before which code: the installer ships the production address, so the
        // field is right for a normal install, and a site on another server says so here instead
        // of someone editing a JSON file in Program Files.
        var address = EnrollDialog.Ask(null, EnrollDialog.Current());
        if (address is null) return;

        if (!Uri.TryCreate(address, UriKind.Absolute, out var api) ||
            (api.Scheme != Uri.UriSchemeHttps && api.Scheme != Uri.UriSchemeHttp))
        {
            MessageBox.Show(
                $"That is not a full http or https address: \"{address}\".",
                "TechMap Connector",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
            return;
        }

        try
        {
            var arguments = $"enroll --api \"{address.TrimEnd('/')}\"";
            Process.Start(new ProcessStartInfo(exe, arguments) { UseShellExecute = true });
        }
        catch (Exception exception) when (exception is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            MessageBox.Show(
                $"Enrolling could not be started: {exception.Message}",
                "TechMap Connector",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
    }

    private static string Truncate(string value) => value.Length <= 63 ? value : value[..60] + "...";

    private StatusSnapshot? Read()
    {
        var path = Path.Combine(_dataDirectory, "status.json");
        if (!File.Exists(path))
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<StatusSnapshot>(File.ReadAllText(path), Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static void OpenPanel()
    {
        // The panel is the web app: the agent has no local UI beyond the state, on purpose.
        Process.Start(new ProcessStartInfo("https://app.techmap.example/connector") { UseShellExecute = true });
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _timer.Dispose();
            _icon.Visible = false;
            _icon.Dispose();
        }

        base.Dispose(disposing);
    }

    /// <summary>
    /// The same shape the service writes. Kept here rather than shared, so that a change to the
    /// service's snapshot does not silently change what the tray compiles against; only the
    /// sentences come from Core.
    /// </summary>
    private sealed record StatusSnapshot(
        string State,
        string? Code,
        int SpoolDepth,
        DateTimeOffset? OldestSpooledAt,
        DateTimeOffset? LastRunAt,
        DateTimeOffset UpdatedAt);
}
