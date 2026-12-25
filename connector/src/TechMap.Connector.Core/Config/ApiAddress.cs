namespace TechMap.Connector.Core.Config;

/// <summary>
/// The address this machine reports to, checked the same way everywhere it can be typed.
///
/// The mistake this exists for cost an hour: an address entered as
/// <c>https://host/api/v1</c> is not a wrong host, it is the wrong thing - the client adds
/// <c>api/v1/connector/...</c> to whatever it is given, so the agent asks for
/// <c>/api/v1/api/v1/connector/handshake</c> and every call 404s while the address looks
/// perfectly reasonable. One sentence, in one place, so the enroll command and the window
/// cannot disagree about it.
/// </summary>
public static class ApiAddress
{
    /// <summary>What a person reads when they typed the API root instead of the server.</summary>
    public const string CarriesAPath =
        "That address carries a path. The connector adds api/v1/connector/... itself, so an address " +
        "ending in /api or /api/v1 asks the server for /api/v1/api/v1/connector/... and every call " +
        "fails. Use the address with nothing after the host, for example " +
        "https://techmapapi-production.up.railway.app.";

    /// <summary>
    /// Accepts a base address and returns it without a trailing slash. Everything else comes
    /// back as one sentence saying what is wrong with it.
    /// </summary>
    public static bool TryNormalise(string? value, out string address, out string problem)
    {
        address = string.Empty;
        problem = string.Empty;

        var trimmed = (value ?? string.Empty).Trim();

        if (trimmed.Length == 0)
        {
            problem = "An address is required, for example https://techmapapi-production.up.railway.app.";
            return false;
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            problem = $"'{trimmed}' is not a full address. It must start with https://.";
            return false;
        }

        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)
        {
            problem = "It must start with https:// (or http:// on a closed network).";
            return false;
        }

        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            // A credential in a URL ends up in logs, in shell history and in the settings file.
            problem = "It must not carry a username or password in it.";
            return false;
        }

        if (!string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment))
        {
            problem = "It must be the base address only, with no query string or fragment.";
            return false;
        }

        if (uri.AbsolutePath.Trim('/').Length > 0)
        {
            problem = CarriesAPath;
            return false;
        }

        address = trimmed.TrimEnd('/');
        return true;
    }
}
