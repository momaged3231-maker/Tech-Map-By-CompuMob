using TechMap.Connector.Core.Api;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class RetryPolicyTests
{
    [Fact]
    public void DoublesFromOneSecondAndStopsAtFiveMinutes()
    {
        Assert.Equal(TimeSpan.FromSeconds(1), RetryPolicy.DelayFor(1, () => 0));
        Assert.Equal(TimeSpan.FromSeconds(2), RetryPolicy.DelayFor(2, () => 0));
        Assert.Equal(TimeSpan.FromSeconds(4), RetryPolicy.DelayFor(3, () => 0));
        Assert.Equal(TimeSpan.FromMinutes(5), RetryPolicy.DelayFor(40, () => 0));
    }

    [Fact]
    public void AddsJitterButNeverBeyondTheCap()
    {
        var withJitter = RetryPolicy.DelayFor(3, () => 1);
        Assert.True(withJitter > TimeSpan.FromSeconds(4));
        Assert.True(withJitter <= RetryPolicy.Cap);
    }

    [Theory]
    [InlineData(429, true)]
    [InlineData(500, true)]
    [InlineData(503, true)]
    [InlineData(400, false)]
    [InlineData(401, false)]
    [InlineData(422, false)]
    public void RetriesOnlyWhatCanChange(int status, bool retryable)
    {
        Assert.Equal(retryable, RetryPolicy.IsRetryable(status));
    }

    [Theory]
    [InlineData(401, true)]
    [InlineData(409, true)]
    [InlineData(426, true)]
    [InlineData(500, false)]
    public void KnowsTheStatusesThatMeanStop(int status, bool terminal)
    {
        Assert.Equal(terminal, RetryPolicy.IsTerminal(status));
    }
}
