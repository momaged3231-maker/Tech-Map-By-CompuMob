using System.Net;
using System.Text;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// Enrollment, and the envelope every connector route answers in.
///
/// These run against a fake handler rather than a server, so they prove what the client sends
/// and how it reads a reply. They cannot prove the server accepts it; that is the e2e suite's
/// job on the API side.
/// </summary>
public sealed class EnrollTests
{
    private const string EnrolledBody = """
        {"data":{"siteId":"9f1c8f0e-0000-4000-8000-000000000001","siteName":"Cairo HQ","token":"site-token-abc","tokenExpiresAt":"2027-03-24T11:00:00.000Z"}}
        """;

    [Fact]
    public async Task SendsNoBearerTokenEvenWhenOneIsOnTheMachine()
    {
        var handler = new Fake(HttpStatusCode.Created, EnrolledBody);
        var client = Client(handler, () => "an-old-site-token");

        await client.EnrollAsync(Request(), CancellationToken.None);

        Assert.Null(handler.Last!.Headers.Authorization);
        Assert.Equal("api/v1/connector/enroll", handler.Last.RequestUri!.AbsolutePath.TrimStart('/'));
        Assert.Equal("1", handler.Last.Headers.GetValues("X-Connector-Api-Version").Single());
        Assert.False(handler.Last.Headers.Contains("Idempotency-Key"));
    }

    [Fact]
    public async Task ReadsTheTokenOutOfTheDataEnvelope()
    {
        var handler = new Fake(HttpStatusCode.Created, EnrolledBody);
        var client = Client(handler, () => null);

        var response = await client.EnrollAsync(Request(), CancellationToken.None);

        Assert.Equal("site-token-abc", response.Token);
        Assert.Equal("Cairo HQ", response.SiteName);
        Assert.Equal(DateTimeOffset.Parse("2027-03-24T11:00:00.000Z"), response.TokenExpiresAt);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest, "CODE_INVALID")]
    [InlineData(HttpStatusCode.Conflict, "CODE_USED")]
    public async Task ReportsTheServersCodeAndDoesNotRetry(HttpStatusCode status, string code)
    {
        var handler = new Fake(status, "{\"error\":{\"code\":\"" + code + "\",\"message\":\"refused\"}}");
        var client = Client(handler, () => null);

        var exception = await Assert.ThrowsAsync<ConnectorApiException>(
            () => client.EnrollAsync(Request(), CancellationToken.None));

        Assert.Equal(code, exception.Code);
        Assert.Equal(status, exception.StatusCode);

        // A used code cannot become unused by asking again, and a retry after a lost reply would
        // come back CODE_USED while a token exists. One attempt, then the person is told.
        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task ReadsThroughTheEnvelopeForTheOtherCallsToo()
    {
        var handler = new Fake(
            HttpStatusCode.OK,
            """
            {"data":{"apiVersion":1,"serverTime":"2026-12-24T18:00:00.000Z","site":{"id":"s1","name":"Cairo HQ","tenantName":"CompuMob"},"tokenExpiresAt":"2027-03-24T11:00:00.000Z","consent":null,"limits":null}}
            """);
        var client = Client(handler, () => "site-token");

        var handshake = await client.HandshakeAsync(new HandshakeRequest("1.0.0", 0, null), CancellationToken.None);

        Assert.Equal(1, handshake.ApiVersion);
        Assert.Equal("Cairo HQ", handshake.Site.Name);
        Assert.Equal("site-token", handler.Last!.Headers.Authorization!.Parameter);
    }

    [Theory]
    [InlineData("CODE_INVALID")]
    [InlineData("CODE_USED")]
    [InlineData("TOKEN_MISSING")]
    [InlineData("CONSENT_EXPIRED")]
    [InlineData("NOT_FOUND")]
    [InlineData("BAD_RESPONSE")]
    public void EveryFailureHasItsOwnSentence(string code)
    {
        var sentence = EnrollOutcome.Describe(code);

        Assert.False(string.IsNullOrWhiteSpace(sentence));
        Assert.DoesNotContain("Exception", sentence);
        Assert.DoesNotContain("   at ", sentence);
        Assert.Equal(sentence, EnrollOutcome.Describe(code, HttpStatusCode.BadRequest));
    }

    [Fact]
    public void TheSentencesDifferSoATechnicianIsNotSentToTheWrongPlace()
    {
        var sentences = new[]
        {
            EnrollOutcome.Describe("CODE_INVALID"),
            EnrollOutcome.Describe("CODE_USED"),
            EnrollOutcome.Describe("CONSENT_EXPIRED"),
            EnrollOutcome.Describe(null),
        };

        Assert.Equal(sentences.Length, sentences.Distinct().Count());
        Assert.Contains("already been used", EnrollOutcome.Describe("CODE_USED"));
        Assert.Contains("not recognised", EnrollOutcome.Describe("CODE_INVALID"));
        Assert.Contains("could not be reached", EnrollOutcome.Describe(null));
    }

    [Theory]
    [InlineData("CODE_INVALID")]
    [InlineData("CODE_USED")]
    [InlineData("TOKEN_MISSING")]
    [InlineData("CONSENT_EXPIRED")]
    [InlineData(null)]
    public void TheTrayLineIsShortAndSaysTheReason(string? code)
    {
        var shortForm = EnrollOutcome.DescribeShort(code);

        Assert.False(string.IsNullOrWhiteSpace(shortForm));
        // A tray tooltip is 63 characters with the product name in front of it.
        Assert.True(shortForm.Length <= 45, $"'{shortForm}' does not fit a tooltip.");
        Assert.DoesNotContain("Exception", shortForm);
    }

    [Fact]
    public void TheTrayLineTellsTheThreeFailuresApart()
    {
        var lines = new[]
        {
            EnrollOutcome.DescribeShort("CODE_INVALID"),
            EnrollOutcome.DescribeShort("CODE_USED"),
            EnrollOutcome.DescribeShort(null),
        };

        Assert.Equal(lines.Length, lines.Distinct().Count());
    }

    [Fact]
    public void A404IsAnAddressProblemAndSaysWhichAddress()
    {
        var sentence = EnrollOutcome.Describe("NOT_FOUND", HttpStatusCode.NotFound, "https://api.example/api/v1");

        // The server answered, so nothing here may tell the technician the code was wrong: a
        // 404 means the request arrived and matched no route, which is the address.
        Assert.Contains("https://api.example/api/v1/api/v1/connector/enroll", sentence);
        Assert.Contains("no /api or /api/v1", sentence);
        Assert.DoesNotContain("code is not recognised", sentence);
        Assert.DoesNotContain("could not be reached", sentence);
    }

    [Fact]
    public void A404WithNoServerCodeIsStillAnAddressProblem()
    {
        var sentence = EnrollOutcome.Describe(null, HttpStatusCode.NotFound, "https://api.example");

        Assert.Contains("https://api.example/api/v1/connector/enroll", sentence);
    }

    [Theory]
    [InlineData("INTERNAL_ERROR")]
    [InlineData("SOMETHING_NEW")]
    public void AnUnknownServerCodeIsNotReportedAsUnreachable(string code)
    {
        var sentence = EnrollOutcome.Describe(code, HttpStatusCode.InternalServerError, "https://api.example");

        // The server answered. Saying it could not be reached sends a technician to check cables
        // that are fine, and hides the code that would name the real fault.
        Assert.Contains(code, sentence);
        Assert.Contains("500", sentence);
        Assert.DoesNotContain("could not be reached", sentence);
    }

    [Theory]
    [InlineData("NOT_FOUND")]
    [InlineData("BAD_RESPONSE")]
    [InlineData("INTERNAL_ERROR")]
    public void TheTrayLineStaysShortForTheNewFailures(string code)
    {
        var shortForm = EnrollOutcome.DescribeShort(code);

        Assert.False(string.IsNullOrWhiteSpace(shortForm));
        Assert.True(shortForm.Length <= 45, $"'{shortForm}' does not fit a tooltip.");
        Assert.DoesNotContain("could not be reached", shortForm);
    }

    private static EnrollRequest Request() =>
        new("ABCD1234", "SITE-PC-01", "1.0.0", "Microsoft Windows NT 10.0.20348.0");

    private static ConnectorApiClient Client(Fake handler, Func<string?> token) =>
        new(
            new HttpClient(handler),
            new ConnectorSettings { ApiBaseUrl = "https://api.techmap.example", SiteId = "s1" },
            _ => Task.FromResult(token()),
            (_, _) => Task.CompletedTask,
            maxAttempts: 6);

    private sealed class Fake : HttpMessageHandler
    {
        private readonly HttpStatusCode _status;
        private readonly string _body;

        public Fake(HttpStatusCode status, string body)
        {
            _status = status;
            _body = body;
        }

        public int Calls { get; private set; }

        public HttpRequestMessage? Last { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            Last = request;
            return Task.FromResult(new HttpResponseMessage(_status)
            {
                Content = new StringContent(_body, Encoding.UTF8, "application/json"),
            });
        }
    }
}
