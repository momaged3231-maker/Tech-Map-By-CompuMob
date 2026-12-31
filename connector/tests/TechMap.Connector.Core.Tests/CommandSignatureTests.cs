using TechMap.Connector.Core.Api;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class CommandSignatureTests
{
    private static readonly string Key = Convert.ToBase64String(new byte[32]);

    private static CommandEnvelope Signed(
        string payload = "{\"version\":\"1.2.0\"}",
        string kind = "update",
        DateTimeOffset? expiresAt = null,
        string? key = null)
    {
        var when = (expiresAt ?? DateTimeOffset.UtcNow.AddHours(1)).ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
        var command = new CommandEnvelope
        {
            Id = "6f0d1c62-1a5c-4c37-9a4f-6c8f0d2b7a10",
            Kind = kind,
            Payload = payload,
            ExpiresAt = when,
            Signature = string.Empty,
        };

        return command with { Signature = CommandSignature.Sign(key ?? Key, CommandSignature.Canonical(command)) };
    }

    private static readonly string[] Kinds = { "scan", "report", "restart", "update" };

    [Fact]
    public void ACommandSignedByTheServerVerifies()
    {
        var command = Signed();
        Assert.Equal(CommandRejection.None, CommandSignature.Check(command, Key, DateTimeOffset.UtcNow, Kinds));
    }

    [Fact]
    public void OneCharacterMovedInThePayloadIsADifferentCommand()
    {
        var command = Signed();
        var altered = command with { Payload = command.Payload + " " };

        Assert.Equal(CommandRejection.BadSignature, CommandSignature.Check(altered, Key, DateTimeOffset.UtcNow, Kinds));
    }

    [Fact]
    public void ACommandSignedWithAnotherMachinesKeyIsRefused()
    {
        var other = Convert.ToBase64String(Enumerable.Repeat((byte)7, 32).ToArray());
        var command = Signed(key: other);

        Assert.Equal(CommandRejection.BadSignature, CommandSignature.Check(command, Key, DateTimeOffset.UtcNow, Kinds));
    }

    [Fact]
    public void AMachineWithoutAKeyRefusesEverything()
    {
        var command = Signed();

        Assert.Equal(CommandRejection.BadSignature, CommandSignature.Check(command, null, DateTimeOffset.UtcNow, Kinds));
        Assert.Equal(CommandRejection.BadSignature, CommandSignature.Check(command, string.Empty, DateTimeOffset.UtcNow, Kinds));
    }

    [Fact]
    public void AnExpiredCommandIsRefusedEvenThoughItVerifies()
    {
        var command = Signed(expiresAt: DateTimeOffset.UtcNow.AddMinutes(-1));

        Assert.Equal(CommandRejection.Expired, CommandSignature.Check(command, Key, DateTimeOffset.UtcNow, Kinds));
    }

    [Fact]
    public void AKindThisBuildDoesNotKnowIsRefusedBeforeAnythingElse()
    {
        var command = Signed(kind: "format-disk");

        Assert.Equal(
            CommandRejection.UnknownKind,
            CommandSignature.Check(command, Key, DateTimeOffset.UtcNow, Kinds));
    }

    [Fact]
    public void ASignatureThatIsNotBase64IsRefusedRatherThanThrowing()
    {
        Assert.False(CommandSignature.Verify(Key, "anything", "not base64 at all"));
        Assert.False(CommandSignature.Verify("not base64", "anything", "AAAA"));
    }

    [Fact]
    public void TheCanonicalStringKeepsEveryFieldApart()
    {
        // Two different commands must never produce the same bytes: the separator is what stops
        // an id and a kind from being shifted into each other.
        var left = CommandSignature.Canonical("id", "scan", "2026-12-31T00:00:00.000Z", "{}");
        var right = CommandSignature.Canonical("id\nscan", "", "2026-12-31T00:00:00.000Z", "{}");

        Assert.NotEqual(left, right);
    }
}
