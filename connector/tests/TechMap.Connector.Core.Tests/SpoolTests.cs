using TechMap.Connector.Core.Spool;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class SpoolTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), $"techmap-spool-{Guid.NewGuid():N}");

    [Fact]
    public async Task KeepsTheNewestWhenTheCapIsReachedAndReportsTheGap()
    {
        var spool = new FileSpoolStore(_directory, maxItems: 2);
        var now = DateTimeOffset.UnixEpoch;

        Assert.Null(await spool.EnqueueAsync("run", "{\"n\":1}", CancellationToken.None));
        now = now.AddSeconds(1);
        Assert.Null(await spool.EnqueueAsync("run", "{\"n\":2}", CancellationToken.None));
        var gap = await spool.EnqueueAsync("run", "{\"n\":3}", CancellationToken.None);

        Assert.NotNull(gap);
        Assert.Equal(2, spool.Count);

        var items = await spool.PeekAsync(10, CancellationToken.None);
        Assert.DoesNotContain(items, item => item.Json.Contains("\"n\":1", StringComparison.Ordinal));
        Assert.Contains(items, item => item.Json.Contains("\"n\":3", StringComparison.Ordinal));
    }

    [Fact]
    public async Task HandsOutGapsOnceAndThenForgetsThem()
    {
        var spool = new FileSpoolStore(_directory, maxItems: 1);

        await spool.EnqueueAsync("run", "{}", CancellationToken.None);
        await spool.EnqueueAsync("run", "{}", CancellationToken.None);

        Assert.Single(await spool.DrainGapsAsync(CancellationToken.None));
        Assert.Empty(await spool.DrainGapsAsync(CancellationToken.None));
    }

    [Fact]
    public async Task SendsTheOldestFirstAndForgetsWhatWasSent()
    {
        var spool = new FileSpoolStore(_directory);

        await spool.EnqueueAsync("run", "{\"n\":1}", CancellationToken.None);
        await spool.EnqueueAsync("observations", "{\"n\":2}", CancellationToken.None);

        var items = await spool.PeekAsync(10, CancellationToken.None);
        Assert.Equal(2, items.Count);
        Assert.Contains("\"n\":1", items[0].Json, StringComparison.Ordinal);

        await spool.RemoveAsync(items[0].Id, CancellationToken.None);
        Assert.Equal(1, spool.Count);
    }

    [Fact]
    public async Task CountsFailuresSoABadItemIsVisible()
    {
        var spool = new FileSpoolStore(_directory);
        await spool.EnqueueAsync("run", "{}", CancellationToken.None);

        var item = (await spool.PeekAsync(1, CancellationToken.None))[0];
        await spool.RecordFailureAsync(item.Id, CancellationToken.None);

        Assert.Equal(1, (await spool.PeekAsync(1, CancellationToken.None))[0].Attempts);
    }

    [Fact]
    public async Task QuarantinesDamagedItemsSoTheQueueDoesNotWedge()
    {
        var spool = new FileSpoolStore(_directory);
        await spool.EnqueueAsync("run", "{\"n\":1}", CancellationToken.None);
        var bad = Path.Combine(_directory, "0000000002-run.json");
        await File.WriteAllTextAsync(bad, "{not json");

        var items = await spool.PeekAsync(10, CancellationToken.None);

        Assert.Single(items);
        Assert.Contains("\"n\":1", items[0].Json, StringComparison.Ordinal);
        Assert.False(File.Exists(bad));
        Assert.True(File.Exists(bad + ".bad"));
    }

    [Fact]
    public async Task NewStoreDoesNotReuseIdsAfterOlderItemsWereDropped()
    {
        var spool = new FileSpoolStore(_directory, maxItems: 2);
        await spool.EnqueueAsync("run", "{\"n\":1}", CancellationToken.None);
        await spool.EnqueueAsync("run", "{\"n\":2}", CancellationToken.None);
        await spool.EnqueueAsync("run", "{\"n\":3}", CancellationToken.None); // drops n:1

        var reopened = new FileSpoolStore(_directory, maxItems: 2);
        await reopened.EnqueueAsync("run", "{\"n\":4}", CancellationToken.None);

        var items = await reopened.PeekAsync(10, CancellationToken.None);
        Assert.Equal(2, items.Count);
        Assert.Contains(items, item => item.Json.Contains("\"n\":3", StringComparison.Ordinal));
        Assert.Contains(items, item => item.Json.Contains("\"n\":4", StringComparison.Ordinal));
    }

    public void Dispose()
    {
        if (Directory.Exists(_directory))
        {
            Directory.Delete(_directory, recursive: true);
        }
    }
}
