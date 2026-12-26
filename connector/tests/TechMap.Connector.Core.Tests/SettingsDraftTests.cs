using TechMap.Connector.Core.Config;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The address and the form behind it.
///
/// The /api mistake is the one that costs a person an hour: the address looks right, the agent
/// starts, and every call 404s. It is tested here so the console and the window cannot disagree
/// about what "right" means, and so the sentence survives a refactor.
/// </summary>
public sealed class SettingsDraftTests
{
    [Theory]
    [InlineData("https://techmapapi-production.up.railway.app")]
    [InlineData("https://techmapapi-production.up.railway.app/")]
    public void AcceptsAServerAddress(string value)
    {
        Assert.True(ApiAddress.TryNormalise(value, out var address, out var problem), problem);
        Assert.False(address.EndsWith('/'));
    }

    [Theory]
    [InlineData("https://host/api")]
    [InlineData("https://host/api/v1")]
    [InlineData("https://host/api/v1/")]
    [InlineData("https://host/connector")]
    public void RefusesTheApiRootWithThePathSentence(string value)
    {
        Assert.False(ApiAddress.TryNormalise(value, out _, out var problem));

        // The sentence names the reason and the fix, because "invalid address" sends the person
        // back to the same field with the same mistake.
        Assert.Equal(ApiAddress.CarriesAPath, problem);
        Assert.Contains("/api/v1/api/v1", problem, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("")]
    [InlineData("techmap.example.com")]
    [InlineData("ftp://techmap.example.com")]
    [InlineData("http://10.0.0.5:8080")]
    [InlineData("https://user:pass@techmap.example.com")]
    [InlineData("https://techmap.example.com/?a=1")]
    public void RefusesWhatIsNotAServerAddress(string value)
    {
        Assert.False(ApiAddress.TryNormalise(value, out _, out var problem));
        Assert.NotEmpty(problem);
    }

    [Fact]
    public void AFormWithAProblemInEveryFieldReportsEveryProblem()
    {
        var draft = new ConnectorSettingsDraft("https://host/api/v1", 1, SnmpEnabled: true, ProtectedCommunity: null);

        var problems = draft.Validate();

        Assert.Equal(3, problems.Count);
    }

    [Fact]
    public void AFilledFormIsAccepted()
    {
        var draft = new ConnectorSettingsDraft("https://techmapapi-production.up.railway.app/", 15, SnmpEnabled: true, "ciphertext");

        Assert.Empty(draft.Validate());
    }

    [Fact]
    public void SavingKeepsTheKeysTheFormDoesNotOwn()
    {
        const string existing = """
            {
              "Connector": {
                "SiteId": "6ec96263-4400-4983-a669-46d47f0cf404",
                "HeartbeatMinutes": 15,
                "ApiBaseUrl": "https://old.example"
              }
            }
            """;

        var draft = new ConnectorSettingsDraft("https://new.example/", 20, SnmpEnabled: false, null);
        var json = draft.ToSettingsJson(existing);

        Assert.Contains("\"SiteId\": \"6ec96263-4400-4983-a669-46d47f0cf404\"", json);
        Assert.Contains("\"HeartbeatMinutes\": 15", json);
        Assert.Contains("\"ApiBaseUrl\": \"https://new.example\"", json);
        Assert.Contains("\"ScanIntervalMinutes\": 20", json);
        Assert.DoesNotContain("old.example", json);
    }

    [Fact]
    public void SavingOverAFileThatCannotBeReadStillWritesTheTwoKeys()
    {
        var draft = new ConnectorSettingsDraft("https://new.example", 60, SnmpEnabled: false, null);

        var json = draft.ToSettingsJson("{ this is not json");

        Assert.Contains("\"ApiBaseUrl\": \"https://new.example\"", json);
        Assert.Contains("\"ScanIntervalMinutes\": 60", json);
    }

    [Fact]
    public void TurningSnmpOffWritesNoCommunityStringAtAll()
    {
        var draft = new ConnectorSettingsDraft("https://new.example", 60, SnmpEnabled: false, "ciphertext");

        Assert.Null(draft.ToSnmpJson());
    }

    [Fact]
    public void TurningSnmpOnWritesTheProtectedValueAndNotAPlainOne()
    {
        var draft = new ConnectorSettingsDraft("https://new.example", 60, SnmpEnabled: true, "AQIDBA==");

        var json = draft.ToSnmpJson();

        Assert.NotNull(json);
        Assert.Contains("\"version\": \"2c\"", json);
        Assert.Contains("\"communityProtected\": \"AQIDBA==\"", json);
        Assert.DoesNotContain("community\"", json);
    }
}
