namespace TechMap.Connector.Core.Api;

/// <summary>
/// How long to wait before trying again.
///
/// A site can be offline for days, so the delay has to grow and stay bounded: a fixed short
/// retry hammers a customer's proxy, and an unbounded one means an agent that comes back
/// once an hour after a week offline. Jitter keeps a fleet of agents on the same site from
/// retrying in lockstep.
/// </summary>
public static class RetryPolicy
{
    public static readonly TimeSpan First = TimeSpan.FromSeconds(1);
    public static readonly TimeSpan Cap = TimeSpan.FromMinutes(5);

    /// <summary>
    /// The delay before attempt <paramref name="attempt"/> (1 = first retry): doubling,
    /// capped, with up to 20% jitter so identical agents do not synchronise.
    /// </summary>
    public static TimeSpan DelayFor(int attempt, Func<double>? jitterSource = null)
    {
        if (attempt < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(attempt), "attempts start at 1");
        }

        var seconds = First.TotalSeconds * Math.Pow(2, Math.Min(attempt - 1, 20));
        var capped = Math.Min(seconds, Cap.TotalSeconds);
        var jitter = (jitterSource ?? Random.Shared.NextDouble)() * 0.2 * capped;
        return TimeSpan.FromSeconds(Math.Min(capped + jitter, Cap.TotalSeconds));
    }

    /// <summary>Whether this status is worth another attempt at all.</summary>
    public static bool IsRetryable(int statusCode) => statusCode is 429 or (>= 500 and <= 599);

    /// <summary>
    /// The statuses that mean "stop, and tell the person": the token is gone, the consent
    /// lapsed, or the agent is too old to be understood.
    /// </summary>
    public static bool IsTerminal(int statusCode) => statusCode is 401 or 409 or 426;
}
