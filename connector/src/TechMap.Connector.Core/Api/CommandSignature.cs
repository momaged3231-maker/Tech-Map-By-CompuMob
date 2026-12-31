using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace TechMap.Connector.Core.Api;

/// <summary>Why an order was refused. Every one of these is a sentence a technician can act on.</summary>
public enum CommandRejection
{
    None,
    UnknownKind,
    BadSignature,
    Expired,
    NotYet,
}

/// <summary>
/// Checking that an order really came from the server, before anything acts on it.
///
/// The server signs with a key it issued to this connector and handed over once, over the TLS
/// channel the site token already authenticated. An order that does not verify is refused, and
/// the refusal is reported: a forged "update" would otherwise be an installer running as
/// LocalSystem on a customer's machine.
///
/// The canonical string is built from exactly what arrived - id, kind, expiry and the payload
/// text - separated by newlines so no field can be shifted into another. The expiry is the wire
/// string, not a re-formatted date: two languages format one instant differently.
/// </summary>
public static class CommandSignature
{
    public static string Canonical(string id, string kind, string expiresAt, string payload) =>
        string.Join("\n", id, kind, expiresAt, payload);

    public static string Canonical(CommandEnvelope command) =>
        Canonical(command.Id, command.Kind, command.ExpiresAt, command.Payload);

    public static string Sign(string keyBase64, string canonical)
    {
        var key = Convert.FromBase64String(keyBase64);
        return Convert.ToBase64String(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(canonical)));
    }

    /// <summary>Constant-time comparison: a signature check that leaks its timing is a hint.</summary>
    public static bool Verify(string keyBase64, string canonical, string signature)
    {
        if (string.IsNullOrEmpty(keyBase64) || string.IsNullOrEmpty(signature))
        {
            return false;
        }

        byte[] key;
        byte[] given;
        try
        {
            key = Convert.FromBase64String(keyBase64);
            given = Convert.FromBase64String(signature);
        }
        catch (FormatException)
        {
            return false;
        }

        if (key.Length == 0 || given.Length != 32)
        {
            return false;
        }

        var expected = HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(canonical));
        return CryptographicOperations.FixedTimeEquals(expected, given);
    }

    /// <summary>
    /// The whole check, in the order that matters: is this a kind this build understands, is it
    /// signed with this machine's key, and is it still worth doing.
    /// </summary>
    public static CommandRejection Check(
        CommandEnvelope command,
        string? keyBase64,
        DateTimeOffset now,
        IReadOnlyCollection<string> supportedKinds)
    {
        if (!supportedKinds.Contains(command.Kind, StringComparer.Ordinal))
        {
            return CommandRejection.UnknownKind;
        }

        if (string.IsNullOrEmpty(keyBase64) || !Verify(keyBase64, Canonical(command), command.Signature))
        {
            return CommandRejection.BadSignature;
        }

        if (!DateTimeOffset.TryParse(
                command.ExpiresAt,
                CultureInfo.InvariantCulture,
                DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal,
                out var expiresAt))
        {
            // An expiry that cannot be read is an expiry that cannot be trusted.
            return CommandRejection.BadSignature;
        }

        return expiresAt <= now ? CommandRejection.Expired : CommandRejection.None;
    }

    /// <summary>The sentence a refusal is reported with, so the panel says why and not just "failed".</summary>
    public static string Explain(CommandRejection rejection) => rejection switch
    {
        CommandRejection.UnknownKind => "This build does not know that command",
        CommandRejection.BadSignature => "The command could not be verified with this machine's key",
        CommandRejection.Expired => "The command expired before this machine picked it up",
        CommandRejection.NotYet => "The command is not valid yet",
        _ => "The command was accepted",
    };
}
