using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace TechMap.Connector.Service;

/// <summary>
/// The last few hundred lines the agent wrote, kept in memory so a diagnostic report can carry
/// them.
///
/// A Windows service has no console, so before this the only record of why something failed was
/// the event log, which nobody can read from the server. The buffer is small on purpose: a
/// report is meant to answer "what happened here", not to be an archive.
/// </summary>
public sealed class LogBufferProvider : ILoggerProvider
{
    public const int Capacity = 400;

    private readonly ConcurrentQueue<string> _lines = new();

    public ILogger CreateLogger(string categoryName) => new BufferLogger(this, categoryName);

    public void Dispose()
    {
        // Nothing to dispose: the queue is the whole state.
    }

    public void Add(string line)
    {
        _lines.Enqueue(line);
        while (_lines.Count > Capacity && _lines.TryDequeue(out _))
        {
            // Keep the newest: the oldest lines are the ones a long-running service outgrows.
        }
    }

    /// <summary>The newest lines, oldest first, so a report reads like a log.</summary>
    public IReadOnlyList<string> Snapshot(int max)
    {
        var all = _lines.ToArray();
        return all.Length <= max ? all : all[(all.Length - max)..];
    }

    private sealed class BufferLogger : ILogger
    {
        private readonly LogBufferProvider _owner;
        private readonly string _category;

        public BufferLogger(LogBufferProvider owner, string category)
        {
            _owner = owner;
            _category = category;
        }

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Information;

        public void Log<TState>(
            LogLevel logLevel,
            EventId eventId,
            TState state,
            Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(logLevel))
            {
                return;
            }

            var line = $"{DateTimeOffset.UtcNow:yyyy-MM-ddTHH:mm:ssZ} {logLevel.ToString().ToUpperInvariant()} {_category}: {formatter(state, exception)}";
            if (exception is not null)
            {
                line += $" ({exception.GetType().Name}: {exception.Message})";
            }

            _owner.Add(line);
        }
    }
}
