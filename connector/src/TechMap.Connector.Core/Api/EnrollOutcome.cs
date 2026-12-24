using System.Net;

namespace TechMap.Connector.Core.Api;

/// <summary>
/// What an enrollment failure means, in words a technician standing at a machine can act on.
///
/// This lives in Core rather than in the tray or the command so there is exactly one copy of
/// each sentence: the tray tooltip, the console output and the tests all read from here. A
/// stack trace in a tray tooltip is not a diagnosis, and "something went wrong" costs a support
/// call that a sentence would have avoided.
///
/// The rule the sentences follow: name the thing that is wrong, not the state the agent is in.
/// A 404 is not a bad code - it is a bad address - and telling a technician his code is wrong
/// when the address is wrong sends him to ask for a new code that will fail the same way.
/// </summary>
public static class EnrollOutcome
{
    /// <summary>
    /// The path the client appends to the configured address. It is named here because the
    /// address must be the server alone: a base URL that already carries /api or /api/v1 makes
    /// the client post to /api/api/v1/... and the server answers 404.
    /// </summary>
    public const string EnrollPath = "api/v1/connector/enroll";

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

    public const string BadResponse =
        "The server answered something this agent did not understand. Check that the address is the API, not the web app.";

    /// <summary>
    /// A 404 from the API means the address is wrong, not the code: the request arrived and
    /// matched no route. The sentence names the address that was tried, so the fix is visible.
    /// </summary>
    public static string AddressWrong(string? apiBaseUrl) =>
        string.IsNullOrWhiteSpace(apiBaseUrl)
            ? "The server address is wrong: nothing answers at the connector's enroll path. The address must be just the server, with no /api or /api/v1 on the end."
            : $"The server address is wrong: {apiBaseUrl.TrimEnd('/')}/api/v1/connector/enroll does not exist. The address must be just the server, e.g. https://your-api-host, with no /api or /api/v1 on the end.";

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
        "NOT_FOUND" => "the API address is wrong",
        "BAD_RESPONSE" or "EMPTY_RESPONSE" => "the server's answer made no sense",
        "UNREACHABLE" => "the server could not be reached",
        null or "" => "the server could not be reached",
        _ => code.Length <= 14 ? $"the server refused it ({code})" : "the server refused the request",
    };

    /// <summary>The sentence for a server code, falling back to the one that fits the transport.</summary>
    public static string Describe(string? code, HttpStatusCode? status = null, string? apiBaseUrl = null) => code switch
    {
        "CODE_INVALID" => CodeInvalid,
        "CODE_USED" => CodeUsed,
        "TOKEN_MISSING" => TokenMissing,
        "TOKEN_REVOKED" or "TOKEN_EXPIRED" => TokenRefused,
        "CONSENT_EXPIRED" => NotAllowed,
        "NOT_FOUND" => AddressWrong(apiBaseUrl),
        "BAD_RESPONSE" or "EMPTY_RESPONSE" => BadResponse,
        "UNREACHABLE" => Unreachable,
        null or "" when status is null => Unreachable,
        null or "" when status == HttpStatusCode.NotFound => AddressWrong(apiBaseUrl),
        null or "" when status == HttpStatusCode.Unauthorized => TokenRefused,
        _ when status == HttpStatusCode.NotFound => AddressWrong(apiBaseUrl),
        _ when status == HttpStatusCode.Unauthorized => TokenRefused,
        _ when status is not null => Refused(code, status.Value),
        _ => Unreachable,
    };

    /// <summary>
    /// A code nobody has a sentence for still says something true: what the server said, and
    /// that the server said it. "Could not be reached" for a server that answered is a lie that
    /// costs an hour of checking cables.
    /// </summary>
    private static string Refused(string? code, HttpStatusCode status) =>
        code is null
            ? $"The server refused the enrollment with HTTP {(int)status} {status}. Check the API address, then try again."
            : $"The server refused the enrollment with HTTP {(int)status} {status} (server code {code}). Check the API address, then try again.";
}
