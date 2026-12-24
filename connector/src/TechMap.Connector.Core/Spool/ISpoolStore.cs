namespace TechMap.Connector.Core.Spool;

/// <summary>One unit of work waiting to reach the API.</summary>
public sealed record SpooledItem
{
    public required string Id { get; init; }

    public required string Kind { get; init; }

    public required string Json { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    /// <summary>How many sends have failed; a batch that keeps failing is kept for inspection.</summary>
    public int Attempts { get; init; }
}

/// <summary>
/// Where findings wait when the API cannot be reached.
///
/// It is bounded on purpose. An agent that keeps everything forever fills a customer's disk;
/// an agent that keeps nothing loses the work. So it keeps the newest, drops the oldest, and
/// returns a gap that travels with the next run: a hole in coverage is reported, never
/// presented as completeness.
/// </summary>
public interface ISpoolStore
{
    int Count { get; }

    DateTimeOffset? OldestAt { get; }

    /// <summary>Adds an item, dropping the oldest if the cap is reached. Returns the gap, if one was made.</summary>
    Task<SpoolGap?> EnqueueAsync(string kind, string json, CancellationToken cancellationToken);

    Task<IReadOnlyList<SpooledItem>> PeekAsync(int max, CancellationToken cancellationToken);

    Task RemoveAsync(string id, CancellationToken cancellationToken);

    Task RecordFailureAsync(string id, CancellationToken cancellationToken);

    /// <summary>Gaps created since the last run was reported, so the server hears about them once.</summary>
    Task<IReadOnlyList<SpoolGap>> DrainGapsAsync(CancellationToken cancellationToken);
}

public sealed record SpoolGap(int Count, DateTimeOffset? OldestDroppedAt);
