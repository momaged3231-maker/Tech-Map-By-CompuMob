using System.Text.Json;
using TechMap.Connector.Core.Diagnostics;

namespace TechMap.Connector.Service;

/// <summary>
/// The one file the tray reads.
///
/// The tray is a separate process, often a separate user, so it cannot ask the service
/// anything over a shared object. A small JSON file written after every state change is
/// enough for "what is it doing", and it cannot leak a token because the token is never put
/// in it.
/// </summary>
public static class Status
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>
    /// Detail and ApiBaseUrl are what a failure actually said: the server's own message, and the
    /// address this machine was pointed at. A code alone ("NOT_FOUND") is not something the tray
    /// can repeat to a technician, and the message is the part that names the mistake.
    /// </summary>
    public sealed record Snapshot(
        string State,
        string? Code,
        int SpoolDepth,
        DateTimeOffset? OldestSpooledAt,
        DateTimeOffset? LastRunAt,
        DateTimeOffset UpdatedAt,
        string? Detail = null,
        string? ApiBaseUrl = null);

    public static void Write(
        string dataDirectory,
        string state,
        string? code,
        int spoolDepth,
        DateTimeOffset? oldest,
        string? detail = null,
        string? apiBaseUrl = null)
    {
        Directory.CreateDirectory(dataDirectory);
        var snapshot = new Snapshot(
            state,
            code,
            spoolDepth,
            oldest,
            ReadLastRun(dataDirectory),
            DateTimeOffset.UtcNow,
            detail,
            apiBaseUrl);
        File.WriteAllText(Path.Combine(dataDirectory, "status.json"), JsonSerializer.Serialize(snapshot, Json));
    }

    /// <summary>
    /// Writes a status the caller decided on. The decision itself lives in Core (PassOutcome),
    /// so the rule "a success clears the reason" is testable without a Windows service.
    /// </summary>
    public static void Write(string dataDirectory, ConnectorStatus status)
    {
        Directory.CreateDirectory(dataDirectory);
        var snapshot = new Snapshot(
            status.State ?? "idle",
            status.Code,
            status.SpoolDepth,
            status.OldestSpooledAt,
            status.LastRunAt,
            status.UpdatedAt,
            status.Detail,
            status.ApiBaseUrl);
        File.WriteAllText(Path.Combine(dataDirectory, "status.json"), JsonSerializer.Serialize(snapshot, Json));
    }

    public static Snapshot? Read(string dataDirectory)
    {
        var path = Path.Combine(dataDirectory, "status.json");
        if (!File.Exists(path))
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<Snapshot>(File.ReadAllText(path), Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static string? ReadState(string dataDirectory) => Read(dataDirectory)?.State;

    public static DateTimeOffset? ReadLastRun(string dataDirectory) => Read(dataDirectory)?.LastRunAt;

    /// <summary>
    /// The scan finished, so whatever went wrong before is over: this writes idle with nothing
    /// attached. It used to carry the previous state and reason forward, which is how a
    /// connector that had failed once kept reporting a failure it had recovered from.
    /// </summary>
    public static void WriteLastRun(string dataDirectory, DateTimeOffset finishedAt)
    {
        var current = Read(dataDirectory);
        var snapshot = new Snapshot(
            "idle",
            null,
            current?.SpoolDepth ?? 0,
            current?.OldestSpooledAt,
            finishedAt,
            DateTimeOffset.UtcNow,
            null,
            current?.ApiBaseUrl);
        File.WriteAllText(Path.Combine(dataDirectory, "status.json"), JsonSerializer.Serialize(snapshot, Json));
    }
}
