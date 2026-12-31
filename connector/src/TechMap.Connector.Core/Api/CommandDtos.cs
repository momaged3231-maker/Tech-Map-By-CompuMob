namespace TechMap.Connector.Core.Api;

/// <summary>
/// One order from the server, exactly as it arrived.
///
/// The payload stays a string until the signature has been checked: the signature covers the
/// bytes on the wire, and a payload that was parsed and re-serialised before checking would be
/// a different document in every language that has its own idea of key order.
/// </summary>
public sealed record CommandEnvelope
{
    public required string Id { get; init; }

    /// <summary>scan, report, restart or update. Anything else is refused.</summary>
    public required string Kind { get; init; }

    public required string Payload { get; init; }

    /// <summary>The wire string, signed as it stands. Reformatting it would break the signature.</summary>
    public required string ExpiresAt { get; init; }

    public required string Signature { get; init; }
}

/// <summary>
/// What "anything for me?" answers.
///
/// The key is present only the first time this machine asks after it was enrolled (or after
/// the server issued a new one): it is stored on the machine and never sent again.
/// </summary>
public sealed record NextCommandResponse
{
    public CommandEnvelope? Command { get; init; }

    public string? SigningKey { get; init; }
}

public sealed record CommandResultRequest(string Status, string? Code, string? Message);

public sealed record ReportUploadRequest
{
    public string? CommandId { get; init; }

    public required string AgentVersion { get; init; }

    public required IReadOnlyDictionary<string, object?> Summary { get; init; }

    public required IReadOnlyDictionary<string, object?> Payload { get; init; }
}

public sealed record ReportAccepted(string Id, int ByteSize);

/// <summary>The payload of an update order: which build, where to get it, and what it must hash to.</summary>
public sealed record UpdateInstruction(string Version, string Url, string Sha256);
