namespace TechMap.Connector.Core.RouterManagement;

/// <summary>Why a command did or could not run.</summary>
public enum RouterCommandStatus
{
    NotFound,
    Unsupported,
    Succeeded,
    Failed,
}

/// <summary>The outcome of one command run.</summary>
public sealed record RouterCommandResult(
    RouterCommandStatus Status,
    RouterCommandAction Action,
    string DeviceKey,
    object? Result,
    string? Error,
    string? UnsupportedReason);
