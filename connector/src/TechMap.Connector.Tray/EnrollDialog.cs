using System.Text.Json;

namespace TechMap.Connector.Tray;

/// <summary>
/// Asking which server this machine belongs to, before the enrollment code is typed.
///
/// The installer ships a default address and, for this deployment, that default is the live API,
/// so a normal install enrols with no questions asked beyond the code. A site that belongs to a
/// different server is pointed at it here rather than by editing a file in Program Files. The
/// address is not a secret - the code is - so it is a plain field, prefilled with what the
/// machine uses now, and the code itself is still typed into the enroll command's own console
/// window, which is the only place it is ever read.
/// </summary>
internal static class EnrollDialog
{
    public static string? Ask(IWin32Window? owner, string current)
    {
        using var form = new Form
        {
            Text = "Enrol this machine",
            FormBorderStyle = FormBorderStyle.FixedDialog,
            StartPosition = FormStartPosition.CenterScreen,
            MinimizeBox = false,
            MaximizeBox = false,
            ClientSize = new Size(460, 150),
            Font = SystemFonts.MessageBoxFont,
        };

        var label = new Label
        {
            Text = "The TechMap server this machine reports to:",
            AutoSize = false,
            Bounds = new Rectangle(14, 14, 430, 20),
        };

        var address = new TextBox
        {
            Text = current,
            Bounds = new Rectangle(14, 38, 430, 24),
        };

        var hint = new Label
        {
            Text = "The enrollment code is asked for in the window that opens next.",
            AutoSize = false,
            Bounds = new Rectangle(14, 68, 430, 20),
            ForeColor = SystemColors.GrayText,
        };

        var ok = new Button
        {
            Text = "Continue",
            DialogResult = DialogResult.OK,
            Bounds = new Rectangle(266, 106, 84, 28),
        };

        var cancel = new Button
        {
            Text = "Cancel",
            DialogResult = DialogResult.Cancel,
            Bounds = new Rectangle(360, 106, 84, 28),
        };

        form.Controls.AddRange(new Control[] { label, address, hint, ok, cancel });
        form.AcceptButton = ok;
        form.CancelButton = cancel;

        return form.ShowDialog(owner) == DialogResult.OK ? address.Text.Trim() : null;
    }

    /// <summary>
    /// The address this machine uses now: what the installer shipped in appsettings.json beside
    /// the executable, falling back to the same production address that file carries.
    /// </summary>
    public static string Current()
    {
        try
        {
            var path = Path.Combine(AppContext.BaseDirectory, "appsettings.json");
            if (File.Exists(path))
            {
                using var document = JsonDocument.Parse(File.ReadAllText(path));
                if (document.RootElement.TryGetProperty("Connector", out var connector) &&
                    connector.TryGetProperty("ApiBaseUrl", out var api) &&
                    api.GetString() is { Length: > 0 } value)
                {
                    return value;
                }
            }
        }
        catch (Exception exception) when (exception is IOException or JsonException or UnauthorizedAccessException)
        {
            // An unreadable settings file is not worth failing the menu on: the field shows the
            // default and the person can type the right address.
        }

        return "https://techmapapi-production.up.railway.app";
    }
}
