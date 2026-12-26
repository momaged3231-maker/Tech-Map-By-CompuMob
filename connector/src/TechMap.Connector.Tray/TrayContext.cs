using System.Diagnostics;
using System.Text.Json;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Diagnostics;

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
    private readonly ToolStripMenuItem _why;
    private readonly string _dataDirectory;
    private StatusSnapshot? _last;

    public TrayContext()
    {
        _dataDirectory = Path.Combine(
            Environment.ExpandEnvironmentVariables(@"%ProgramData%\TechMap\Connector"));

        var menu = new ContextMenuStrip();

        // Enrolling is the tray's job, not the installer's: the person is standing at the machine
        // with the code in hand, and the installer stays non-interactive beyond a path and an
        // account. The command asks for the code itself, so the code never passes through here.
        menu.Items.Add("Enrol this machine...", null, (_, _) => StartEnroll());

        // A tooltip has room for the reason in five words. This has room for the server's own
        // message and the address that was tried, which is what a technician needs to fix it.
        _why = new ToolStripMenuItem("Why the last attempt failed...", null, (_, _) => ShowWhy()) { Visible = false };
        menu.Items.Add(_why);

        menu.Items.Add("Open the connector window...", null, (_, _) => OpenWindow());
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
            _last = snapshot;
            _why.Visible = true;
            _icon.Text = Truncate($"TechMap Connector: {EnrollOutcome.DescribeShort(snapshot.Code)}");
            return;
        }

        _last = snapshot;
        // Anything else that carries a reason - a scan that could not run, an API refusal - has
        // one too, and the tooltip has no room for it.
        _why.Visible = !string.IsNullOrWhiteSpace(snapshot.Code) || !string.IsNullOrWhiteSpace(snapshot.Detail);

        var offline = snapshot.SpoolDepth > 0
            ? $", {snapshot.SpoolDepth} waiting{(snapshot.OldestSpooledAt is null ? "" : $" since {snapshot.OldestSpooledAt:ddd HH:mm}")}"
            : string.Empty;

        // The text is what a technician reads at a customer site: state, and whether anything is
        // waiting to be sent. A code is appended only when there is one, because a code with no
        // explanation is noise.
        _icon.Text = Truncate($"TechMap Connector: {Describe(snapshot.State)}{offline}");
    }

    private static string Describe(string state) => ConnectorState.Describe(state);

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
                $"That is not a full https address: \"{address}\".",
                "TechMap Connector",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
            return;
        }

        try
        {
            var arguments = $"enroll --api \"{address.TrimEnd('/')}\"";
            Process.Start(new ProcessStartInfo(exe, arguments)
            {
                UseShellExecute = true,
                // Enrollment writes token/status/settings under ProgramData.
                Verb = "runas",
            });
        }
        catch (System.ComponentModel.Win32Exception exception) when (exception.NativeErrorCode == 1223)
        {
            // The administrator prompt was declined; nothing changed.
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

    /// <summary>
    /// The whole failure, in the words the server and the client used: the sentence that says
    /// what is wrong, the address this machine was pointed at, and the server's own message.
    /// </summary>
    private void ShowWhy()
    {
        var snapshot = _last ?? Read();
        if (snapshot is null) return;

        var lines = new List<string>();
        if (string.Equals(snapshot.State, "no-credentials", StringComparison.OrdinalIgnoreCase))
        {
            // The one failure with no server in it: the community string lives on this machine
            // only, so the sentence has to say where to type it.
            lines.Add("This machine has no SNMP community string, so a scan still sweeps the network but cannot name what it finds beyond an address and a MAC.");
            lines.Add(string.Empty);
            lines.Add("Set it once, as an administrator, and the next scan will use it:");
            lines.Add(@"& 'C:\Program Files\TechMap Connector\TechMap.Connector.Service.exe' snmp-config");
        }
        else if (string.Equals(snapshot.State, "not-enrolled", StringComparison.OrdinalIgnoreCase))
        {
            lines.Add(EnrollOutcome.Describe(snapshot.Code, null, snapshot.ApiBaseUrl));
        }
        else
        {
            // A state with a reason: say the state in words, then the reason below it.
            lines.Add($"The connector is {Describe(snapshot.State)}.");
        }

        if (!string.IsNullOrWhiteSpace(snapshot.ApiBaseUrl))
        {
            lines.Add(string.Empty);
            lines.Add($"Address this machine used: {snapshot.ApiBaseUrl}");
        }

        if (!string.IsNullOrWhiteSpace(snapshot.Detail))
        {
            lines.Add($"Detail: {snapshot.Detail}");
        }

        if (snapshot.UpdatedAt != default)
        {
            lines.Add($"Last attempt: {snapshot.UpdatedAt.ToLocalTime():yyyy-MM-dd HH:mm}");
        }

        MessageBox.Show(
            string.Join(Environment.NewLine, lines),
            "TechMap Connector",
            MessageBoxButtons.OK,
            MessageBoxIcon.Information);
    }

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

    private void OpenWindow()
    {
        // The window is the control surface: what was found, and Scan now. The tray keeps the
        // one-glance state and hands anything with a button in it to the window.
        var exe = Path.Combine(AppContext.BaseDirectory, "TechMap.Connector.Ui.exe");
        if (!File.Exists(exe))
        {
            MessageBox.Show(
                $"The connector window was not found next to the tray ({exe}). Reinstall the connector.",
                "TechMap Connector",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
            return;
        }

        Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true });
    }

    private void OpenPanel()
    {
        // The panel is the web app, at the site's own connector page when this machine already
        // knows its site. The address comes from the same settings files the service reads, so a
        // tenant on another server opens the right one.
        var web = (ConnectorSetting("WebBaseUrl") ?? DefaultWebBaseUrl).TrimEnd('/');
        var siteId = ConnectorSetting("SiteId");
        var url = string.IsNullOrWhiteSpace(siteId)
            ? $"{web}/sites"
            : $"{web}/sites/{siteId}/connector";
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }

    private const string DefaultWebBaseUrl = "https://tech-map-by-compumob-production.up.railway.app";

    /// <summary>
    /// One key out of the settings files, layered the way the service layers them: the shipped
    /// appsettings.json beside the executable, then settings.json beside it, then settings.json
    /// in the data folder - later files win. Only non-secret keys are read here; the token is
    /// never in these files.
    /// </summary>
    private string? ConnectorSetting(string key)
    {
        string? value = null;

        foreach (var path in new[]
                 {
                     Path.Combine(AppContext.BaseDirectory, "appsettings.json"),
                     Path.Combine(AppContext.BaseDirectory, "settings.json"),
                     Path.Combine(_dataDirectory, "settings.json"),
                 })
        {
            try
            {
                if (!File.Exists(path)) continue;
                using var document = JsonDocument.Parse(File.ReadAllText(path));
                if (document.RootElement.TryGetProperty("Connector", out var connector) &&
                    connector.TryGetProperty(key, out var setting) &&
                    setting.GetString() is { Length: > 0 } found)
                {
                    value = found;
                }
            }
            catch (Exception exception) when (exception is IOException or JsonException or UnauthorizedAccessException)
            {
                // An unreadable file is not worth failing the menu on: the default stands.
            }
        }

        return value;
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
        DateTimeOffset UpdatedAt,
        string? Detail = null,
        string? ApiBaseUrl = null);
}
