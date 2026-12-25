using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using TechMap.Connector.Core.Config;

namespace TechMap.Connector.Ui;

/// <summary>
/// Saving the settings the window edits.
///
/// The files the service reads live in <c>%ProgramData%\TechMap\Connector</c>, which an ordinary
/// user cannot write - so saving is the second thing this program does elevated, and it does it
/// the same way Start/Stop does: one short-lived copy of this executable with a single argument,
/// Windows' own permission prompt, and nothing left running as administrator afterwards.
///
/// The community string never appears in the payload in clear text. It is protected here, in the
/// window, with DPAPI at machine scope - which is the scope the service (LocalSystem) can read -
/// and what crosses to the elevated copy is the ciphertext.
/// </summary>
public static class SettingsWriter
{
    private const string Switch = "--apply-settings";

    /// <summary>ERROR_CANCELLED: the person answered no to the Windows permission prompt.</summary>
    private const int Cancelled = 1223;

    public static string DataDirectory { get; } =
        Environment.ExpandEnvironmentVariables(@"%ProgramData%\TechMap\Connector");

    public static string SavedSentence { get; private set; } =
        "Saved. Restart the service so it reads the new settings.";

    public static string DeclinedSentence { get; private set; } =
        "Windows asked whether this account may change the connector's settings and the answer was no, so nothing changed.";

    /// <summary>
    /// Validates, then saves. Returns the sentence to show: what was wrong, what happened, or
    /// that it worked. It never throws - a Save button that does nothing and says nothing is
    /// the failure this avoids.
    /// </summary>
    public static async Task<string> SaveAsync(ConnectorSettingsDraft draft)
    {
        var problems = draft.Validate();
        if (problems.Count > 0)
        {
            return string.Join(Environment.NewLine, problems);
        }

        var payload = Path.Combine(Path.GetTempPath(), $"techmap-settings-{Guid.NewGuid():N}.json");

        try
        {
            File.WriteAllText(
                payload,
                JsonSerializer.Serialize(new Payload(draft.ToSettingsJson(ReadExistingSettings()), draft.ToSnmpJson())));

            if (ServiceControl.IsElevated)
            {
                return Apply(payload) == 0 ? SavedSentence : "Windows would not write the settings. Nothing was changed.";
            }

            return await RelaunchElevatedAsync(payload);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            return $"The settings could not be prepared: {exception.Message}";
        }
        finally
        {
            try
            {
                if (File.Exists(payload)) File.Delete(payload);
            }
            catch (IOException)
            {
                // A leftover temporary file is not worth failing a save over.
            }
        }
    }

    /// <summary>The elevated half: no window, one write, one exit code.</summary>
    public static int ApplyHeadless(string payloadPath) => Apply(payloadPath);

    /// <summary>
    /// Protects a community string for the machine, so the file the service reads holds a value
    /// only this machine can decrypt. Never logged, never returned in clear text.
    /// </summary>
    public static string ProtectCommunity(string community) =>
        Convert.ToBase64String(
            ProtectedData.Protect(Encoding.UTF8.GetBytes(community), null, DataProtectionScope.LocalMachine));

    /// <summary>The settings file as it is now, or null when there is none.</summary>
    public static string? ReadExistingSettings()
    {
        try
        {
            var path = Path.Combine(DataDirectory, "settings.json");
            return File.Exists(path) ? File.ReadAllText(path) : null;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>The scan interval the service will use, or null when nothing says.</summary>
    public static int? ReadScanIntervalMinutes()
    {
        try
        {
            var json = ReadExistingSettings();
            if (json is null)
            {
                return null;
            }

            using var document = JsonDocument.Parse(json);
            return document.RootElement.TryGetProperty("Connector", out var connector) &&
                   connector.TryGetProperty("ScanIntervalMinutes", out var interval) &&
                   interval.TryGetInt32(out var minutes)
                ? minutes
                : null;
        }
        catch (Exception exception) when (exception is IOException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static async Task<string> RelaunchElevatedAsync(string payload)
    {
        var path = Environment.ProcessPath;

        if (string.IsNullOrEmpty(path))
        {
            return "This program could not find its own file to start elevated.";
        }

        try
        {
            using var elevated = Process.Start(new ProcessStartInfo(path)
            {
                UseShellExecute = true,
                Verb = "runas",
                Arguments = $"{Switch} \"{payload}\"",
            });

            if (elevated is null)
            {
                return "Windows did not start the elevated step.";
            }

            await elevated.WaitForExitAsync();

            return elevated.ExitCode == 0
                ? SavedSentence
                : "Windows would not write the settings. Nothing was changed.";
        }
        catch (Win32Exception exception) when (exception.NativeErrorCode == Cancelled)
        {
            return DeclinedSentence;
        }
        catch (Exception exception) when (exception is Win32Exception or InvalidOperationException)
        {
            return $"The settings could not be saved: {exception.Message}";
        }
    }

    private static int Apply(string payloadPath)
    {
        try
        {
            var payload = JsonSerializer.Deserialize<Payload>(File.ReadAllText(payloadPath));
            if (payload is null)
            {
                return 1;
            }

            Directory.CreateDirectory(DataDirectory);
            File.WriteAllText(Path.Combine(DataDirectory, "settings.json"), payload.SettingsJson);

            var snmpPath = Path.Combine(DataDirectory, "snmp.json");
            if (payload.SnmpJson is null)
            {
                // SNMP off means no credential on this machine, not a credential nobody uses.
                if (File.Exists(snmpPath)) File.Delete(snmpPath);
            }
            else
            {
                File.WriteAllText(snmpPath, payload.SnmpJson);
            }

            return 0;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or JsonException)
        {
            return 1;
        }
    }

    private sealed record Payload(string SettingsJson, string? SnmpJson);
}
