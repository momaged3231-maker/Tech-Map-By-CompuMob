using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class HttpTitleTests
{
    [Fact]
    public void A_device_that_names_itself_on_its_page_gives_that_name()
    {
        const string html = "<html><head><title>HIKVISION DS-2CD2143G0-I</title></head><body></body></html>";

        Assert.Equal("HIKVISION DS-2CD2143G0-I", HttpTitle.Extract(html));
    }

    [Fact]
    public void The_title_is_decoded_and_flattened_onto_one_line()
    {
        const string html = "<title>\n   Axis   Camera &amp; Co\n</title>";

        Assert.Equal("Axis Camera & Co", HttpTitle.Extract(html));
    }

    [Fact]
    public void A_page_with_no_title_names_nothing()
    {
        Assert.Null(HttpTitle.Extract("<html><body>Login</body></html>"));
        Assert.Null(HttpTitle.Extract(""));
        Assert.Null(HttpTitle.Extract(null));
    }

    [Fact]
    public void A_placeholder_title_is_not_a_device_name()
    {
        Assert.Null(HttpTitle.Extract("<title>404 Not Found</title>"));
        Assert.Null(HttpTitle.Extract("<title>Untitled Document</title>"));
        Assert.Null(HttpTitle.Extract("<title>   </title>"));
    }

    [Fact]
    public void A_title_that_is_really_a_paragraph_is_not_kept_as_a_name()
    {
        var longTitle = new string('x', 200);

        Assert.Null(HttpTitle.Extract($"<title>{longTitle}</title>"));
    }
}
