using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.Json;

namespace TechMap.Connector.Service;

/// <summary>
/// Writing the SNMP credentials for this machine, and nothing else.
///
/// The spec is explicit that the community string never leaves the agent machine (§3: "the
/// API never receives them and cannot ask for them"; §13: "community strings never leave the
/// machine"). So there is no server endpoint that hands one over: a technician types it here,
/// on the machine, once, and it is written to snmp.json protected with DPAPI at LocalMachine
/// scope, exactly as §5.4 describes.
///
/// The value is read with the echo off, never accepted as a command-line argument (argv is
/// visible in the process list and in shell history), never written to a log, and never
/// printed back. The command prints the path and nothing else.
/// </summary>
public static class SnmpConfigCommand
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private const string DefaultDataDirectory = @"%ProgramData%\TechMap\Connector";

    public static int Run(IReadOnlyList<string> arguments)
    {
        var dataDirectory = ResolveDataDirectory(arguments);

        Console.WriteLine("TechMap connector: SNMP credentials for this machine.");
        Console.WriteLine("The community string is written only here, encrypted with DPAPI (LocalMachine).");
        Console.WriteLine("It is never sent to the API and never written to a log.");
        Console.WriteLine();

        Console.Write("SNMP version (2c): ");
        var version = (Console.ReadLine() ?? "2c").Trim();
        if (!string.Equals(version, "2c", StringComparison.OrdinalIgnoreCase))
        {
            // v3 is not part of v1: the decision record allows v2c per tenant and never
            // approved v3, and the walker refuses it by name. Refusing here says so early,
            // while a person is standing at the machine.
            Console.Error.WriteLine("Only v2c is supported by this connector.");
            return 2;
        }

        Console.Write("Community string (not echoed): ");
        var community = ReadSecret();
        if (string.IsNullOrWhiteSpace(community))
        {
            Console.Error.WriteLine("A community string is required; nothing was written.");
            return 2;
        }

        if (community.Length > 255)
        {
            Console.Error.WriteLine("That community string is longer than SNMP allows; nothing was written.");
            return 2;
        }

        var path = Path.Combine(dataDirectory, "snmp.json");
        try
        {
            Directory.CreateDirectory(dataDirectory);
            var stored = new SnmpCredentialsProvider.StoredCredentials(
                Version: "2c",
                CommunityProtected: Protect(community),
                UserName: null,
                AuthPasswordProtected: null,
                PrivacyPasswordProtected: null);
            File.WriteAllText(path, JsonSerializer.Serialize(stored, Json));
            RestrictToSystemAndAdmins(path);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or CryptographicException)
        {
            Console.Error.WriteLine($"Could not write {path}: {exception.Message}");
            return 2;
        }

        Console.WriteLine();
        Console.WriteLine($"Written to {path}. The value itself is not shown again.");
        return 0;
    }

    /// <summary>`--data-dir &lt;path&gt;` for an install that does not use the default folder.</summary>
    private static string ResolveDataDirectory(IReadOnlyList<string> arguments)
    {
        for (var index = 0; index < arguments.Count - 1; index++)
        {
            if (string.Equals(arguments[index], "--data-dir", StringComparison.OrdinalIgnoreCase))
            {
                return Environment.ExpandEnvironmentVariables(arguments[index + 1]);
            }
        }

        return Environment.ExpandEnvironmentVariables(DefaultDataDirectory);
    }

    /// <summary>Reads a secret without echoing it, which is the whole reason this is not a flag.</summary>
    private static string ReadSecret()
    {
        if (Console.IsInputRedirected)
        {
            // Piped input is allowed for an unattended install; it is the installer's job to
            // keep it out of a log, which is why the interactive path is the default.
            return (Console.ReadLine() ?? string.Empty).Trim();
        }

        var buffer = new StringBuilder();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return buffer.ToString();
            }

            if (key.Key == ConsoleKey.Backspace)
            {
                if (buffer.Length > 0) buffer.Length--;
                continue;
            }

            if (!char.IsControl(key.KeyChar)) buffer.Append(key.KeyChar);
        }
    }

    private static string Protect(string value) =>
        Convert.ToBase64String(
            ProtectedData.Protect(
                Encoding.UTF8.GetBytes(value),
                optionalEntropy: null,
                scope: DataProtectionScope.LocalMachine));

    private static void RestrictToSystemAndAdmins(string path)
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        try
        {
            var fileInfo = new FileInfo(path);
            var security = fileInfo.GetAccessControl();
            security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);

            var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
            var admins = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
            security.SetAccessRule(new FileSystemAccessRule(system, FileSystemRights.FullControl, AccessControlType.Allow));
            security.SetAccessRule(new FileSystemAccessRule(admins, FileSystemRights.FullControl, AccessControlType.Allow));
            fileInfo.SetAccessControl(security);
        }
        catch (Exception) when (OperatingSystem.IsWindows())
        {
            // Best effort: DPAPI still protects the content; ACL hardening reduces exposure.
        }
    }
}
