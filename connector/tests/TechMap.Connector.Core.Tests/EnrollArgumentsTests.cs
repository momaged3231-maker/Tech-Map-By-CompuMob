using TechMap.Connector.Core.Config;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The flags the enroll command takes. Parsing lives in Core so it can be tested here: the
/// command itself targets Windows, and a person typing a wrong flag at a machine should get a
/// sentence, not an exception.
/// </summary>
public sealed class EnrollArgumentsTests
{
    [Fact]
    public void TakesAnApiAddressAndTrimsTheTrailingSlash()
    {
        Assert.True(EnrollArguments.TryParse(["--api", "https://techmap.example/"], out var parsed, out var problem));

        Assert.Null(problem);
        Assert.Equal("https://techmap.example", parsed.ApiBaseUrl);
        Assert.Null(parsed.DataDirectory);
    }

    [Fact]
    public void TakesNoFlagsAtAll()
    {
        Assert.True(EnrollArguments.TryParse([], out var parsed, out var problem));

        Assert.Null(problem);
        Assert.Null(parsed.ApiBaseUrl);
        Assert.Null(parsed.DataDirectory);
    }

    [Theory]
    [InlineData("ftp://techmap.example", "must start with https")]
    [InlineData("techmap.example", "not a full address")]
    [InlineData("https://user:secret@techmap.example", "must not carry a username or password")]
    [InlineData("https://techmap.example/api?token=abc", "base address only")]
    public void RefusesAnAddressThatWouldNotWorkOrWouldLeak(string address, string expected)
    {
        Assert.False(EnrollArguments.TryParse(["--api", address], out _, out var problem));

        Assert.NotNull(problem);
        Assert.Contains(expected, problem);
    }

    [Fact]
    public void RefusesAFlagWithNoValue()
    {
        Assert.False(EnrollArguments.TryParse(["--api"], out _, out var problem));
        Assert.Contains("--api needs an address", problem);
    }

    [Fact]
    public void RefusesToAcceptTheCodeOnTheCommandLine()
    {
        // The code is read from the console with the echo off; a code in argv is a code in the
        // process list and in the shell history.
        Assert.False(EnrollArguments.TryParse(["ABCD1234"], out _, out var problem));

        Assert.Contains("never passed on the command line", problem);
    }

    [Fact]
    public void TakesADataDirectoryForADebuggingInstall()
    {
        Assert.True(EnrollArguments.TryParse(["--data-dir", @"D:\connector"], out var parsed, out _));

        Assert.Equal(@"D:\connector", parsed.DataDirectory);
    }

    [Fact]
    public void EveryProblemSaysHowToCallTheCommand()
    {
        foreach (var arguments in new[] { new[] { "--api" }, new[] { "--nonsense" } })
        {
            Assert.False(EnrollArguments.TryParse(arguments, out _, out var problem));
            Assert.Contains("Usage:", problem);
        }
    }
}
