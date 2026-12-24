namespace TechMap.Connector.Core.Config;

/// <summary>
/// What the agent needs to start. Validated on load, because a bad base URL or a zero
/// interval turns into "the connector does not work" at a customer site, where the person
/// looking at it cannot see why.
/// </summary>
public sealed record ConnectorSettings
{
    public required string ApiBaseUrl { get; init; }

    public required string SiteId { get; init; }

    public int HeartbeatMinutes { get; init; } = 15;

    public int ScanIntervalMinutes { get; init; } = 60;

    public int MaxConcurrentDevices { get; init; } = 20;

    public int MaxPacketsPerSecond { get; init; } = 50;

    public string DataDirectory { get; init; } = @"%ProgramData%\TechMap\Connector";

    /// <summary>Cheap checks that stop a misconfigured install from starting.</summary>
    public IReadOnlyList<string> Validate()
    {
        var problems = new List<string>();

        if (!Uri.TryCreate(ApiBaseUrl, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
        {
            problems.Add("ApiBaseUrl must be an absolute http or https URL.");
        }
        else if (uri.Scheme != Uri.UriSchemeHttps)
        {
            // Plain HTTP would put a site token and a network map on the wire in the clear.
            problems.Add("ApiBaseUrl must use https; the site token is not sent over plain HTTP.");
        }

        if (string.IsNullOrWhiteSpace(SiteId))
        {
            problems.Add("SiteId is required.");
        }

        if (HeartbeatMinutes < 1)
        {
            problems.Add("HeartbeatMinutes must be at least 1.");
        }

        if (ScanIntervalMinutes < 5)
        {
            problems.Add("ScanIntervalMinutes must be at least 5; a faster loop is a load test, not discovery.");
        }

        if (MaxConcurrentDevices is < 1 or > 100)
        {
            problems.Add("MaxConcurrentDevices must be between 1 and 100.");
        }

        if (MaxPacketsPerSecond is < 1 or > 500)
        {
            problems.Add("MaxPacketsPerSecond must be between 1 and 500.");
        }

        return problems;
    }

    public string ResolvedDataDirectory => Environment.ExpandEnvironmentVariables(DataDirectory);
}
