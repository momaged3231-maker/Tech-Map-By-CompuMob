using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class SsdpTests
{
    // Captured from a network printer answering an M-SEARCH.
    private const string PrinterAnswer = "HTTP/1.1 200 OK\r\n" +
        "CACHE-CONTROL: max-age=1800\r\n" +
        "EXT:\r\n" +
        "LOCATION: http://10.0.0.31:80/description.xml\r\n" +
        "SERVER: EPSON UPnP/1.0 EPSON-HTTP/1.0\r\n" +
        "ST: urn:schemas-upnp-org:device:Printer:1\r\n" +
        "USN: uuid:11111111-2222-3333-4444-555555555555::urn:schemas-upnp-org:device:Printer:1\r\n" +
        "\r\n";

    private const string Description = """
        <?xml version="1.0"?>
        <root xmlns="urn:schemas-upnp-org:device-1-0">
          <specVersion><major>1</major><minor>0</minor></specVersion>
          <device>
            <deviceType>urn:schemas-upnp-org:device:Printer:1</deviceType>
            <friendlyName>FRONT DESK RECEIPT</friendlyName>
            <manufacturer>Seiko Epson Corporation</manufacturer>
            <modelName>EPSON TM-T88VI</modelName>
            <modelNumber>M338A</modelNumber>
            <serialNumber>SN-0001</serialNumber>
            <presentationURL>/</presentationURL>
          </device>
        </root>
        """;

    [Fact]
    public void An_answer_is_read_with_its_location_and_its_own_claim_about_itself()
    {
        var answer = Ssdp.Parse(PrinterAnswer);

        Assert.NotNull(answer);
        Assert.Equal("urn:schemas-upnp-org:device:Printer:1", answer!.SearchTarget);
        Assert.Equal("http://10.0.0.31:80/description.xml", answer.Location);
        Assert.Equal("EPSON UPnP/1.0 EPSON-HTTP/1.0", answer.Server);
        Assert.False(answer.IsNotification);
    }

    [Fact]
    public void Header_names_are_matched_without_caring_about_case()
    {
        const string answer = "HTTP/1.1 200 OK\r\nlocation: http://10.0.0.9/d.xml\r\nst: upnp:rootdevice\r\n\r\n";

        var parsed = Ssdp.Parse(answer);

        Assert.NotNull(parsed);
        Assert.Equal("http://10.0.0.9/d.xml", parsed!.Location);
    }

    [Fact]
    public void A_notification_is_marked_as_one_rather_than_mistaken_for_an_answer()
    {
        const string notify = "NOTIFY * HTTP/1.1\r\nNT: upnp:rootdevice\r\nLOCATION: http://10.0.0.9/d.xml\r\n\r\n";

        var parsed = Ssdp.Parse(notify);

        Assert.NotNull(parsed);
        Assert.True(parsed!.IsNotification);
        Assert.Equal("upnp:rootdevice", parsed.SearchTarget);
    }

    [Fact]
    public void A_datagram_that_is_not_ssdp_is_not_a_device()
    {
        Assert.Null(Ssdp.Parse("hello"));
        Assert.Null(Ssdp.Parse("<html>router</html>"));
        Assert.Null(Ssdp.Parse(""));
    }

    [Fact]
    public void An_answer_with_no_search_target_is_dropped()
    {
        Assert.Null(Ssdp.Parse("HTTP/1.1 200 OK\r\nLOCATION: http://10.0.0.9/d.xml\r\n\r\n"));
    }

    [Fact]
    public void The_description_gives_the_name_maker_and_model_the_datagram_never_had()
    {
        var description = Ssdp.ParseDescription(Description);

        Assert.NotNull(description);
        Assert.Equal("FRONT DESK RECEIPT", description!.FriendlyName);
        Assert.Equal("Seiko Epson Corporation", description.Manufacturer);
        Assert.Equal("EPSON TM-T88VI", description.ModelName);
        Assert.Equal("M338A", description.ModelNumber);
        Assert.True(description.SaysItIsAPrinter);
    }

    [Fact]
    public void A_description_that_is_not_one_names_nothing()
    {
        Assert.Null(Ssdp.ParseDescription("<html><body>404</body></html>"));
        Assert.Null(Ssdp.ParseDescription("not xml"));
    }

    [Fact]
    public void A_device_without_a_device_type_is_not_named_from_a_guess()
    {
        const string description = """
            <root xmlns="urn:schemas-upnp-org:device-1-0">
              <device><friendlyName>Something</friendlyName></device>
            </root>
            """;

        Assert.Null(Ssdp.ParseDescription(description));
    }

    [Fact]
    public void A_device_that_does_not_declare_a_printer_is_not_made_one()
    {
        const string description = """
            <root xmlns="urn:schemas-upnp-org:device-1-0">
              <device>
                <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
                <friendlyName>Lobby TV</friendlyName>
              </device>
            </root>
            """;

        var parsed = Ssdp.ParseDescription(description);

        Assert.NotNull(parsed);
        Assert.False(parsed!.SaysItIsAPrinter);
    }

    [Fact]
    public void The_search_request_uses_the_crlf_a_udp_reader_expects()
    {
        var request = Ssdp.BuildSearch("urn:schemas-upnp-org:device:Printer:1", 2);

        Assert.Contains("\r\n", request);
        Assert.DoesNotContain("\n\n", request.Replace("\r\n", "\n", StringComparison.Ordinal).Replace("\n", "", StringComparison.Ordinal) + "\n");
        Assert.Contains("MAN: \"ssdp:discover\"", request);
        Assert.Contains("ST: urn:schemas-upnp-org:device:Printer:1", request);
        Assert.Contains("MX: 2", request);
    }
}
