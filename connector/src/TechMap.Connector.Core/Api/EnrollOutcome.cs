using System.Net;

namespace TechMap.Connector.Core.Api;

/// <summary>
/// What an enrollment failure means, in words a technician standing at a machine can act on.
///
/// This lives in Core rather than in the tray or the command so there is exactly one copy of
/// each sentence: the tray tooltip, the console output and the tests all read from here. A
/// stack trace in a tray tooltip is not a diagnosis, and "something went wrong" costs a support
/// call that a sentence would have avoided.
/// </summary>
public static class EnrollOutcome
{
    public const string CodeInvalid =
        "That enrollment code is not recognised. Check it with whoever issued it, or ask for a new one.";

    public const string CodeUsed =
        "That enrollment code has already been used. Ask an owner to issue a new one.";

    public const string TokenMissing =
        "This machine has no site token yet. Enrol it with a code from the site's Connector panel.";

    public const string TokenRefused =
        "The server refused this machine's token. Ask an owner for a new enrollment code.";

    public const string NotAllowed =
        "This site is not allowed to be scanned yet. Ask an owner to allow it in the site's Connector panel.";

    public const string Unreachable =
        "The server could not be reached. Check the API address in settings.json and this machine's network, then try again.";

    /// <summary>
    /// The same answer in the few words a tray tooltip has room for. The tooltip is what a
    /// technician sees without opening anything, so it has to say the reason, not the state.
    /// </summary>
    public static string DescribeShort(string? code) => code switch
    {
        "CODE_INVALID" => "that enrollment code was not recognised",
        "CODE_USED" => "that enrollment code has already been used",
        "TOKEN_MISSING" => "this machine is not enrolled yet",
        "TOKEN_REVOKED" or "TOKEN_EXPIRED" => "the server refused this machine's token",
        "CONSENT_EXPIRED" => "this site is not allowed to be scanned yet",
        _ => "the server could not be reached",
    };

    /// <summary>The sentence for a server code, falling back to the one that fits the transport.</summary>
    public static string Describe(string? code, HttpStatusCode? status = null) => code switch
    {
        "CODE_INVALID" => CodeInvalid,
        "CODE_USED" => CodeUsed,
        "TOKEN_MISSING" => TokenMissing,
        "TOKEN_REVOKED" or "TOKEN_EXPIRED" => TokenRefused,
        "CONSENT_EXPIRED" => NotAllowed,
        null or "" when status is null => Unreachable,
        _ when status == HttpStatusCode.Unauthorized => TokenRefused,
        _ => Unreachable,
    };
}
