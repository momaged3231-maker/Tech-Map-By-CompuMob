using System.Diagnostics;
using System.Text.Json;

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
            _icon.Text = "TechMap Connector: the service has not reported yet";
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
        "scanning" => "scanning now",
        "no-consent" => "not allowed to scan this site",
        "stopped" => "stopped: needs attention",
        _ => "idle",
    };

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

    /// <summary>The same shape the service writes; kept here so the tray needs no reference to it.</summary>
    private sealed record StatusSnapshot(
        string State,
        string? Code,
        int SpoolDepth,
        DateTimeOffset? OldestSpooledAt,
        DateTimeOffset? LastRunAt,
        DateTimeOffset UpdatedAt);
}
