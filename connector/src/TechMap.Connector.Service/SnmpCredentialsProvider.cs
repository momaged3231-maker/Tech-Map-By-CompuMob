using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Service;

/// <summary>
/// Reads the SNMP credentials from the agent's own folder, decrypting the secrets with DPAPI.
///
/// The credentials never go to the API and never appear in a log. If the file is missing the
/// agent does not invent a default community string: it refuses the run and says what to
/// configure, because a guessed "public" is how a scan becomes noise on somebody's network.
/// </summary>
public static class SnmpCredentialsProvider
{
    // Public within the assembly on purpose: System.Text.Json will not construct a private
    // type, and this would have failed at the first run rather than at compile time.
    public sealed record StoredCredentials(
        string Version,
        string? CommunityProtected,
        string? UserName,
        string? AuthPasswordProtected,
        string? PrivacyPasswordProtected);

    public static Task<SnmpCredentials> LoadAsync(string dataDirectory)
    {
        var path = Path.Combine(dataDirectory, "snmp.json");
        if (!File.Exists(path))
        {
            throw new InvalidOperationException(
                "No SNMP credentials are configured on this agent (snmp.json is missing).");
        }

        var stored = JsonSerializer.Deserialize<StoredCredentials>(File.ReadAllText(path))
                     ?? throw new InvalidOperationException("snmp.json could not be read.");

        return Task.FromResult(new SnmpCredentials
        {
            Version = stored.Version,
            Community = Unprotect(stored.CommunityProtected),
            UserName = stored.UserName,
            AuthPassword = Unprotect(stored.AuthPasswordProtected),
            PrivacyPassword = Unprotect(stored.PrivacyPasswordProtected),
        });
    }

    private static string? Unprotect(string? base64)
    {
        if (string.IsNullOrWhiteSpace(base64))
        {
            return null;
        }

        var bytes = ProtectedData.Unprotect(Convert.FromBase64String(base64), null, DataProtectionScope.LocalMachine);
        return Encoding.UTF8.GetString(bytes);
    }
}
