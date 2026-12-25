using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class OnvifDeviceInformationTests
{
    private const string Response = """
        <s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"
                    xmlns:tds="http://www.onvif.org/ver10/device/wsdl">
          <s:Body>
            <tds:GetDeviceInformationResponse>
              <tds:Manufacturer>HIKVISION</tds:Manufacturer>
              <tds:Model>DS-2CD2143G0-I</tds:Model>
              <tds:FirmwareVersion>V5.6.3 build 190807</tds:FirmwareVersion>
              <tds:SerialNumber>DS-2CD2143G0-I20200101AAWR123456789</tds:SerialNumber>
              <tds:HardwareId>88</tds:HardwareId>
            </tds:GetDeviceInformationResponse>
          </s:Body>
        </s:Envelope>
        """;

    [Fact]
    public void A_camera_that_answers_gives_its_maker_and_model()
    {
        var identity = OnvifDeviceInformation.Parse(Response);

        Assert.NotNull(identity);
        Assert.Equal("HIKVISION", identity!.Manufacturer);
        Assert.Equal("DS-2CD2143G0-I", identity.Model);
        Assert.Equal("DS-2CD2143G0-I20200101AAWR123456789", identity.SerialNumber);
    }

    [Fact]
    public void Every_value_says_it_was_observed_by_the_onvif_probe()
    {
        var values = OnvifDeviceInformation.Parse(Response)!.Values();

        Assert.Equal(5, values.Count);
        Assert.All(values, value => Assert.Equal(DiscoveryMethod.Onvif, value.Method));
        Assert.All(values, value => Assert.Equal(EvidenceSource.Observed, value.Source));
        Assert.All(values, value => Assert.Equal("GetDeviceInformation", value.Detail));
    }

    [Fact]
    public void A_soap_fault_is_not_an_identity()
    {
        const string fault = """
            <s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">
              <s:Body><s:Fault><s:Reason><s:Text>Not Authorized</s:Text></s:Reason></s:Fault></s:Body>
            </s:Envelope>
            """;

        Assert.Null(OnvifDeviceInformation.Parse(fault));
    }

    [Fact]
    public void An_answer_with_nothing_in_it_is_not_an_identity()
    {
        const string empty = """
            <s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"
                        xmlns:tds="http://www.onvif.org/ver10/device/wsdl">
              <s:Body><tds:GetDeviceInformationResponse /></s:Body>
            </s:Envelope>
            """;

        Assert.Null(OnvifDeviceInformation.Parse(empty));
    }

    [Fact]
    public void A_response_that_is_missing_a_field_keeps_the_fields_it_has()
    {
        const string partial = """
            <tds:GetDeviceInformationResponse xmlns:tds="http://www.onvif.org/ver10/device/wsdl">
              <tds:Model>P3245-LVE</tds:Model>
            </tds:GetDeviceInformationResponse>
            """;

        var identity = OnvifDeviceInformation.Parse(partial);

        Assert.NotNull(identity);
        Assert.Equal("P3245-LVE", identity!.Model);
        Assert.Null(identity.Manufacturer);
        Assert.Single(identity.Values());
    }

    [Fact]
    public void Something_that_is_not_xml_is_not_an_identity()
    {
        Assert.Null(OnvifDeviceInformation.Parse("<html>login</html>"));
        Assert.Null(OnvifDeviceInformation.Parse("not xml"));
    }
}
