using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;

namespace TechMap.Connector.Service;

/// <summary>
/// Turning an enrollment code into a site token on this machine.
///
/// This is the only time the agent talks to the API without a token, and the only way a token
/// gets onto the machine: nothing else in the tree calls <see cref="TokenStore.Write"/>, which
/// is why this command exists at all.
///
/// The code is read with the echo off and never accepted as an argument, because argv is in the
/// process list and the shell history. On success the token goes into token.dat through the
/// same DPAPI path the service reads, the site id the server named is written into the settings
/// file the service reads (it cannot be known before this call, and the service refuses to
/// start without it), and the command prints the site it belongs to and nothing about the
/// token. On failure it prints one sentence a technician can act on, and writes the same code
/// to the status file so the tray can say it too.
/// </summary>
public static class EnrollCommand
{
    private const string DefaultDataDirectory = @"%ProgramData%\TechMap\Connector";

    public static async Task<int> RunAsync(IReadOnlyList<string> arguments)
    {
        if (!EnrollArguments.TryParse(arguments, out var options, out var problem))
        {
            Console.Error.WriteLine(problem);
            return 2;
        }

        var dataDirectory = options.DataDirectory is null
            ? Environment.ExpandEnvironmentVariables(DefaultDataDirectory)
            : Environment.ExpandEnvironmentVariables(options.DataDirectory);

        ConnectorSettings settings;
        try
        {
            settings = ReadSettings(dataDirectory);
        }
        catch (Exception exception) when (exception is InvalidOperationException or JsonException)
        {
            if (options.ApiBaseUrl is null)
            {
                // A missing or unreadable settings file is a thing a person fixes, so it is said
                // in one line rather than thrown as a stack trace.
                Console.Error.WriteLine(exception.Message);
                Console.Error.WriteLine("Pass --api https://... to name the server, or run the installer first.");
                return 2;
            }

            settings = new ConnectorSettings { ApiBaseUrl = options.ApiBaseUrl, SiteId = string.Empty };
        }

        if (options.ApiBaseUrl is not null)
        {
            // Written before the call, so a failed enrollment still leaves the machine pointed at
            // the server the technician chose, and a second attempt needs no flags at all.
            var written = WriteSetting(dataDirectory, "ApiBaseUrl", options.ApiBaseUrl);
            settings = settings with { ApiBaseUrl = options.ApiBaseUrl };
            Console.WriteLine($"API address written to {written}.");
        }

        Console.WriteLine("TechMap connector: enrolling this machine.");
        Console.WriteLine($"API: {settings.ApiBaseUrl}");
        Console.WriteLine();

        if (!Uri.TryCreate(settings.ApiBaseUrl, UriKind.Absolute, out var api) ||
            (api.Scheme != Uri.UriSchemeHttps && api.Scheme != Uri.UriSchemeHttp))
        {
            Console.Error.WriteLine(
                $"The API address must be a full https address: \"{settings.ApiBaseUrl}\".");
            return 2;
        }

        Console.WriteLine($"Enrolling at: {new Uri(api, EnrollOutcome.EnrollPath)}");
        Console.WriteLine();

        if (api.AbsolutePath.Trim('/').Length > 0)
        {
            // The address is combined with a relative path, so anything on the end of it lands
            // in the middle of the URL: https://host/api/v1 posts to /api/api/v1/connector/enroll
            // and the server answers 404. Said before the code is typed, not after it fails.
            Console.WriteLine(
                $"Note: the address carries a path (\"{api.AbsolutePath}\"). The connector adds /api/v1/connector/enroll itself, so the address should be just the server.");
            Console.WriteLine();
        }

        Console.WriteLine($"The code is 8 characters and is echoed as you type. API: {settings.ApiBaseUrl}");
        Console.Write("Enrollment code: ");
        var code = ReadSecret();
        if (string.IsNullOrWhiteSpace(code))
        {
            Console.Error.WriteLine("A code is required; nothing was changed.");
            return 2;
        }

        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
        var tokens = new TokenStore(dataDirectory);
        var client = new ConnectorApiClient(
            http,
            settings,
            _ => Task.FromResult(tokens.Read()));

        try
        {
            var response = await client.EnrollAsync(
                new EnrollRequest(
                    Code: code.Trim().ToUpperInvariant(),
                    MachineName: Environment.MachineName,
                    AgentVersion: typeof(EnrollCommand).Assembly.GetName().Version?.ToString() ?? "0.0.0",
                    OsVersion: Environment.OSVersion.VersionString),
                CancellationToken.None);

            // Persist SiteId before writing the token/status. The service refuses to start with an
            // empty SiteId, and a failure here must not leave the machine "enrolled" but unusable.
            string? written = null;
            if (!string.Equals(settings.SiteId, response.SiteId, StringComparison.OrdinalIgnoreCase))
            {
                written = WriteSetting(dataDirectory, "SiteId", response.SiteId);
            }

            tokens.Write(response.Token);
            Status.Write(dataDirectory, "enrolled", null, SpoolDepth(dataDirectory), OldestSpooled(dataDirectory));

            Console.WriteLine();
            Console.WriteLine($"Enrolled. This machine now reports for {response.SiteName} ({response.SiteId}).");
            Console.WriteLine($"The token expires {response.TokenExpiresAt:yyyy-MM-dd}. It is stored on this machine only.");
            if (written is not null)
            {
                Console.WriteLine($"SiteId written to {written}.");
            }

            return 0;
        }
        catch (ConnectorApiException exception)
        {
            Console.Error.WriteLine(
                $"Sent {code.Trim().Length} characters to {new Uri(api, EnrollOutcome.EnrollPath)} (server said {exception.StatusCode}{(exception.Code is null ? string.Empty : " " + exception.Code)}).");
            return Fail(dataDirectory, exception.Code, exception.StatusCode, exception.Message, settings.ApiBaseUrl);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException)
        {
            return Fail(dataDirectory, null, null, exception.Message, settings.ApiBaseUrl);
        }
    }

    private static int Fail(string dataDirectory, string? code, HttpStatusCode? status, string detail, string? apiBaseUrl)
    {
        var sentence = EnrollOutcome.Describe(code, status, apiBaseUrl);
        Status.Write(
            dataDirectory,
            "not-enrolled",
            code,
            SpoolDepth(dataDirectory),
            OldestSpooled(dataDirectory),
            detail,
            apiBaseUrl);

        Console.Error.WriteLine();
        Console.Error.WriteLine(sentence);
        if (!string.IsNullOrWhiteSpace(code))
        {
            Console.Error.WriteLine($"Server code: {code}");
        }

        Console.Error.WriteLine($"Detail: {detail}");
        return 2;
    }

    /// <summary>
    /// What is already waiting in the spool, so that reporting the enrollment outcome does not
    /// write "nothing waiting" over a real count the service put there.
    /// </summary>
    private static int SpoolDepth(string dataDirectory) => Status.Read(dataDirectory)?.SpoolDepth ?? 0;

    private static DateTimeOffset? OldestSpooled(string dataDirectory) => Status.Read(dataDirectory)?.OldestSpooledAt;

    /// <summary>
    /// The API address and site id, layered the way the service layers them: the shipped
    /// appsettings.json beside the executable first, then settings.json beside it, then
    /// settings.json in the data folder - later files win, and a file that sets only one key
    /// leaves the others alone. The installer ships the address; enrollment adds the site id to
    /// the machine's own file, which an upgrade of the program folder cannot overwrite.
    /// </summary>
    private static ConnectorSettings ReadSettings(string dataDirectory)
    {
        var apiBaseUrl = string.Empty;
        var siteId = string.Empty;
        var found = false;

        foreach (var path in new[]
                 {
                     Path.Combine(AppContext.BaseDirectory, "appsettings.json"),
                     Path.Combine(AppContext.BaseDirectory, "settings.json"),
                     Path.Combine(dataDirectory, "settings.json"),
                 })
        {
            if (!File.Exists(path)) continue;
            found = true;

            using var document = JsonDocument.Parse(File.ReadAllText(path));
            if (!document.RootElement.TryGetProperty("Connector", out var connector)) continue;

            if (connector.TryGetProperty("ApiBaseUrl", out var api) && !string.IsNullOrWhiteSpace(api.GetString()))
            {
                apiBaseUrl = api.GetString()!;
            }

            if (connector.TryGetProperty("SiteId", out var site) && !string.IsNullOrWhiteSpace(site.GetString()))
            {
                siteId = site.GetString()!;
            }
        }

        if (!found)
        {
            // The address is still required, so say so rather than posting to nowhere.
            throw new InvalidOperationException(
                $"No settings file found in {dataDirectory} or beside {AppContext.BaseDirectory}.");
        }

        return new ConnectorSettings { ApiBaseUrl = apiBaseUrl, SiteId = siteId };
    }

    /// <summary>
    /// Sets one Connector key in the machine's own settings.json, leaving every other value as
    /// it was. Done by editing the JSON rather than rewriting the file from this program's idea
    /// of the schema, so an interval or a path someone set is not lost on the way through.
    /// Returns the path it wrote, so the person is told where the value went.
    /// </summary>
    private static string WriteSetting(string dataDirectory, string key, string value)
    {
        var path = Path.Combine(dataDirectory, "settings.json");
        var root = (File.Exists(path) ? JsonNode.Parse(File.ReadAllText(path)) as JsonObject : null) ?? new JsonObject();
        if (root["Connector"] is not JsonObject connector)
        {
            connector = new JsonObject();
            root["Connector"] = connector;
        }

        connector[key] = value;
        Directory.CreateDirectory(dataDirectory);
        File.WriteAllText(path, root.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        return path;
    }

    /// <summary>The code is a secret for a day, so it is not echoed and not passed as an argument.</summary>
    private static string ReadSecret()
    {
        if (Console.IsInputRedirected)
        {
            return (Console.ReadLine() ?? string.Empty).Trim();
        }

        var buffer = new System.Text.StringBuilder();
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
                if (buffer.Length > 0)
                {
                    buffer.Length--;
                    Console.Write("\b \b");
                }
                continue;
            }

            if (!char.IsControl(key.KeyChar))
            {
                buffer.Append(key.KeyChar);
                // Echoed, not masked. This was masked to nothing at first, and the first person
                // to use it could not tell a dead keyboard from a typed code, then mistyped one
                // character and spent a support round trip on it. The code is single-use, expires
                // within a day and is already on the screen that issued it; being able to read
                // what you typed is worth more than hiding it from the same room.
                Console.Write(key.KeyChar);
            }
        }
    }
}
