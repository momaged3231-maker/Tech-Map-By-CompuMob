using System.Globalization;
using System.Text.Json;

namespace TechMap.Connector.Core.Spool;

/// <summary>
/// A spool of JSON files in the agent's own data folder.
///
/// Files rather than a database on purpose: a customer's server may have no SQLite, the
/// volume is small, and a file that is half-written is one lost item rather than a corrupt
/// store. Names sort in arrival order, so "oldest first" is the directory listing.
/// </summary>
public sealed class FileSpoolStore : ISpoolStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly string _directory;
    private readonly int _maxItems;
    private readonly Func<DateTimeOffset> _now;
    private readonly List<SpoolGap> _gaps = new();
    private long _sequence;

    public FileSpoolStore(string directory, int maxItems = 5000, Func<DateTimeOffset>? now = null)
    {
        _directory = directory;
        _maxItems = maxItems;
        _now = now ?? (() => DateTimeOffset.UtcNow);
        Directory.CreateDirectory(_directory);
        _sequence = NextSequenceSeed();
    }

    public int Count => Files().Count();

    private long NextSequenceSeed()
    {
        long max = 0;
        foreach (var file in Files())
        {
            var name = Path.GetFileNameWithoutExtension(file);
            var dash = name.IndexOf('-');
            if (dash > 0 && long.TryParse(name[..dash], NumberStyles.None, CultureInfo.InvariantCulture, out var value))
            {
                max = Math.Max(max, value);
            }
        }

        return max;
    }

    public DateTimeOffset? OldestAt
    {
        get
        {
            var oldest = Files().OrderBy(name => name, StringComparer.Ordinal).FirstOrDefault();
            if (oldest is null)
            {
                return null;
            }

            try
            {
                return JsonSerializer.Deserialize<SpooledItem>(File.ReadAllText(oldest), Json)?.CreatedAt;
            }
            catch (JsonException)
            {
                return null;
            }
        }
    }

    public async Task<SpoolGap?> EnqueueAsync(string kind, string json, CancellationToken cancellationToken)
    {
        SpoolGap? gap = null;
        while (Files().Count() >= _maxItems)
        {
            var dropped = await DropOldestAsync(cancellationToken);
            if (dropped is null)
            {
                break;
            }

            gap = new SpoolGap(1, dropped);
            _gaps.Add(gap);
        }

        _sequence++;
        var item = new SpooledItem
        {
            Id = $"{_sequence.ToString("D10", CultureInfo.InvariantCulture)}-{kind}",
            Kind = kind,
            Json = json,
            CreatedAt = _now(),
        };

        await File.WriteAllTextAsync(Path.Combine(_directory, $"{item.Id}.json"), JsonSerializer.Serialize(item, Json), cancellationToken);
        return gap;
    }

    public async Task<IReadOnlyList<SpooledItem>> PeekAsync(int max, CancellationToken cancellationToken)
    {
        var items = new List<SpooledItem>();
        foreach (var path in Files().OrderBy(name => name, StringComparer.Ordinal))
        {
            if (items.Count >= max)
            {
                break;
            }

            try
            {
                var text = await File.ReadAllTextAsync(path, cancellationToken);
                var item = JsonSerializer.Deserialize<SpooledItem>(text, Json);
                if (item is not null)
                {
                    items.Add(item);
                }
            }
            catch (JsonException)
            {
                // A damaged item cannot be sent and would wedge the queue forever; quarantine it.
                Quarantine(path);
            }
            catch (IOException)
            {
                // A transient read failure should not block healthy items.
            }
        }

        return items;
    }

    public Task RemoveAsync(string id, CancellationToken cancellationToken)
    {
        var path = Path.Combine(_directory, $"{id}.json");
        if (File.Exists(path))
        {
            File.Delete(path);
        }

        return Task.CompletedTask;
    }

    public async Task RecordFailureAsync(string id, CancellationToken cancellationToken)
    {
        var path = Path.Combine(_directory, $"{id}.json");
        if (!File.Exists(path))
        {
            return;
        }

        try
        {
            var item = JsonSerializer.Deserialize<SpooledItem>(await File.ReadAllTextAsync(path, cancellationToken), Json);
            if (item is null)
            {
                return;
            }

            await File.WriteAllTextAsync(
                path,
                JsonSerializer.Serialize(item with { Attempts = item.Attempts + 1 }, Json),
                cancellationToken);
        }
        catch (JsonException)
        {
            // A damaged item cannot be updated; quarantine it so it does not wedge the queue.
            Quarantine(path);
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    public Task<IReadOnlyList<SpoolGap>> DrainGapsAsync(CancellationToken cancellationToken)
    {
        var drained = _gaps.ToList();
        _gaps.Clear();
        return Task.FromResult<IReadOnlyList<SpoolGap>>(drained);
    }

    private IEnumerable<string> Files() => Directory.EnumerateFiles(_directory, "*.json");

    private static void Quarantine(string path)
    {
        try
        {
            var bad = path + ".bad";
            if (File.Exists(bad))
            {
                File.Delete(bad);
            }

            File.Move(path, bad);
        }
        catch (IOException)
        {
            // Best effort: leaving it is better than crashing the loop.
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    private async Task<DateTimeOffset?> DropOldestAsync(CancellationToken cancellationToken)
    {
        var oldest = Files().OrderBy(name => name, StringComparer.Ordinal).FirstOrDefault();
        if (oldest is null)
        {
            return null;
        }

        DateTimeOffset? createdAt = null;
        try
        {
            createdAt = JsonSerializer.Deserialize<SpooledItem>(await File.ReadAllTextAsync(oldest, cancellationToken), Json)?.CreatedAt;
        }
        catch (JsonException)
        {
            // A damaged file is dropped like any other; the gap record is what matters.
        }

        File.Delete(oldest);
        return createdAt;
    }
}
