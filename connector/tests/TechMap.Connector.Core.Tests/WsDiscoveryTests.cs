using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class WsDiscoveryTests
{
    // Captured from a network printer answering a Probe, trimmed to what the parser reads.
    private const string PrinterMatch = """
        <?xml version="1.0" encoding="utf-8"?>
        <soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"
                       xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing"
                       xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery"
                       xmlns:wprt="http://schemas.microsoft.com/windows/2006/08/wdp/print">
          <soap:Body>
            <wsd:ProbeMatches>
              <wsd:ProbeMatch>
                <wsa:EndpointReference>
                  <wsa:Address>urn:uuid:11111111-2222-3333-4444-555555555555</wsa:Address>
                </wsa:EndpointReference>
                <wsd:Types>wprt:PrintDeviceType</wsd:Types>
                <wsd:Scopes>onvif://www.onvif.org/name/FRONT-DESK http://example/wsd/print</wsd:Scopes>
                <wsd:XAddrs>http://10.0.0.31:5357/11111111-2222-3333-4444-555555555555</wsd:XAddrs>
              </wsd:ProbeMatch>
            </wsd:ProbeMatches>
          </soap:Body>
        </soap:Envelope>
        """;

    private const string CameraMatch = """
        <?xml version="1.0" encoding="utf-8"?>
        <soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"
                       xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing"
                       xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery"
                       xmlns:dn="http://www.onvif.org/ver10/network/wsdl">
          <soap:Body>
            <wsd:ProbeMatches>
              <wsd:ProbeMatch>
                <wsa:EndpointReference>
                  <wsa:Address>urn:uuid:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee</wsa:Address>
                </wsa:EndpointReference>
                <wsd:Types>dn:NetworkVideoTransmitter</wsd:Types>
                <wsd:Scopes>onvif://www.onvif.org/name/Lobby</wsd:Scopes>
                <wsd:XAddrs>http://10.0.0.40/onvif/device_service</wsd:XAddrs>
              </wsd:ProbeMatch>
            </wsd:ProbeMatches>
          </soap:Body>
        </soap:Envelope>
        """;

    [Fact]
    public void A_printer_that_says_it_is_a_printer_is_read_as_one()
    {
        var devices = WsDiscovery.ParseProbeMatches(PrinterMatch);

        var device = Assert.Single(devices);
        Assert.Equal(WsDiscoveryClass.Printer, device.DeviceClass);
        Assert.Equal("urn:uuid:11111111-2222-3333-4444-555555555555", device.EndpointReference);
        Assert.Contains("http://10.0.0.31:5357/11111111-2222-3333-4444-555555555555", device.Addresses);
        Assert.Equal("FRONT-DESK", device.Name);
    }

    [Fact]
    public void A_camera_on_the_same_port_is_classified_as_a_camera_not_a_printer()
    {
        var device = Assert.Single(WsDiscovery.ParseProbeMatches(CameraMatch));

        Assert.Equal(WsDiscoveryClass.Camera, device.DeviceClass);
    }

    [Fact]
    public void A_device_that_claims_nothing_recognisable_stays_unknown()
    {
        const string match = """
            <soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"
                           xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing"
                           xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery">
              <soap:Body>
                <wsd:ProbeMatches>
                  <wsd:ProbeMatch>
                    <wsa:EndpointReference><wsa:Address>urn:uuid:99999999-0000-0000-0000-000000000000</wsa:Address></wsa:EndpointReference>
                    <wsd:Types>vendor:SomethingElse</wsd:Types>
                  </wsd:ProbeMatch>
                </wsd:ProbeMatches>
              </soap:Body>
            </soap:Envelope>
            """;

        var device = Assert.Single(WsDiscovery.ParseProbeMatches(match));

        Assert.Equal(WsDiscoveryClass.Unknown, device.DeviceClass);
    }

    [Fact]
    public void A_stray_datagram_is_not_a_device_and_does_not_stop_the_scan()
    {
        Assert.Empty(WsDiscovery.ParseProbeMatches("not xml at all"));
        Assert.Empty(WsDiscovery.ParseProbeMatches("<html><body>router admin page</body></html>"));
    }

    [Fact]
    public void A_match_without_an_endpoint_reference_is_skipped()
    {
        const string match = """
            <soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"
                           xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery">
              <soap:Body>
                <wsd:ProbeMatches>
                  <wsd:ProbeMatch><wsd:Types>wprt:PrintDeviceType</wsd:Types></wsd:ProbeMatch>
                </wsd:ProbeMatches>
              </soap:Body>
            </soap:Envelope>
            """;

        Assert.Empty(WsDiscovery.ParseProbeMatches(match));
    }

    [Fact]
    public void The_probe_is_a_ws_discovery_probe_with_the_message_id_it_was_given()
    {
        var id = Guid.Parse("0f8fad5b-d9cb-469f-a165-70867728950e");

        var probe = WsDiscovery.BuildProbe(id);

        Assert.Contains("urn:uuid:0f8fad5b-d9cb-469f-a165-70867728950e", probe);
        Assert.Contains("discovery/Probe", probe);
        Assert.Contains("wsd:Probe", probe);
    }
}
