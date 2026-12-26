using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Model;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class LadderMergeTests
{
    private static WsDiscoveryDevice WsPrinter(string address, string name) => new()
    {
        EndpointReference = "urn:uuid:11111111-2222-3333-4444-555555555555",
        Addresses = new[] { $"http://{address}:5357/device" },
        Types = new[] { "wprt:PrintDeviceType" },
        Scopes = new[] { $"onvif://www.onvif.org/name/{name}" },
        DeviceClass = WsDiscoveryClass.Printer,
        Name = name,
    };

    private static SsdpResponse SsdpWithDescription(string friendly, string manufacturer, string model) => new()
    {
        SearchTarget = "urn:schemas-upnp-org:device:Printer:1",
        Location = "http://10.0.0.31:80/description.xml",
        Description = new SsdpDeviceDescription
        {
            DeviceType = "urn:schemas-upnp-org:device:Printer:1",
            FriendlyName = friendly,
            Manufacturer = manufacturer,
            ModelName = model,
        },
    };

    [Fact]
    public void Two_probes_describing_one_box_make_one_device_and_both_stay_visible()
    {
        var answers = new LadderAnswers
        {
            WsDiscovery = new[] { WsPrinter("10.0.0.31", "FRONT-DESK") },
            Ssdp = new[] { ("10.0.0.31", SsdpWithDescription("FRONT DESK RECEIPT", "Seiko Epson Corporation", "EPSON TM-T88VI")) },
        };

        var device = Assert.Single(LadderMerge.Merge(answers));

        Assert.Equal("10.0.0.31", device.Address);
        Assert.Equal("FRONT-DESK", device.Name);
        Assert.Equal("EPSON TM-T88VI", device.Model);
        Assert.Contains(device.Values, v => v.Method == DiscoveryMethod.WsDiscovery);
        Assert.Contains(device.Values, v => v.Method == DiscoveryMethod.Ssdp);
    }

    [Fact]
    public void A_device_that_only_answered_a_port_probe_is_a_device_and_stays_unnamed()
    {
        var answers = new LadderAnswers
        {
            OpenPorts = new Dictionary<string, IReadOnlyList<int>> { ["10.0.0.55"] = new[] { 9100 } },
        };

        var device = Assert.Single(LadderMerge.Merge(answers));

        Assert.Null(device.Name);
        Assert.True(device.LooksLikeAPrinter);
        Assert.StartsWith("Unnamed device at 10.0.0.55. Found by a port probe.", device.Sentence);
        Assert.Contains("nothing on the device has confirmed it is a printer", device.Sentence);
    }

    [Fact]
    public void The_sentence_says_which_probes_found_the_device()
    {
        var answers = new LadderAnswers
        {
            Mdns = new[]
            {
                new MdnsService
                {
                    Service = "_ipp._tcp.local",
                    InstanceName = "RECEIPT._ipp._tcp.local",
                    Host = "10.0.0.31",
                    Port = 631,
                    Text = new Dictionary<string, string> { ["ty"] = "EPSON TM-T88VI" },
                },
            },
        };

        var device = Assert.Single(LadderMerge.Merge(answers));

        Assert.Equal("EPSON TM-T88VI", device.Model);
        Assert.Contains("Found by mDNS", device.Sentence);
        Assert.DoesNotContain("printer port", device.Sentence);
    }

    [Fact]
    public void A_upnp_description_declares_the_device_type()
    {
        var answers = new LadderAnswers
        {
            Ssdp = new[] { ("10.0.0.1", new SsdpResponse
            {
                SearchTarget = "urn:schemas-upnp-org:device:InternetGatewayDevice:1",
                Description = new SsdpDeviceDescription
                {
                    DeviceType = "urn:schemas-upnp-org:device:InternetGatewayDevice:1",
                    FriendlyName = "Gateway",
                },
            }) },
        };

        var device = Assert.Single(LadderMerge.Merge(answers));
        var type = Assert.Single(device.Values, v => v.Field == "type");

        Assert.Equal("Router", type.Value);
        Assert.Equal(EvidenceSource.Observed, type.Source);
    }

    [Fact]
    public void A_hostname_is_not_a_device_address()
    {
        // An mDNS SRV host can be a .local name. Devices are keyed by IP (the server's
        // last_address column is inet), so that answer is dropped rather than reported.
        var answers = new LadderAnswers
        {
            Mdns = new[]
            {
                new MdnsService
                {
                    Service = "_ipp._tcp.local",
                    InstanceName = "KYOCERA._ipp._tcp.local",
                    Host = "KM63FB82.local",
                    Port = 631,
                    Text = new Dictionary<string, string> { ["ty"] = "TASKalfa" },
                },
            },
        };

        Assert.Empty(LadderMerge.Merge(answers));
    }

    [Fact]
    public void Devices_come_back_in_address_order_with_nine_before_ten()
    {
        var answers = new LadderAnswers
        {
            Titles = new Dictionary<string, string>
            {
                ["10.0.0.10"] = "Cam Ten",
                ["10.0.0.9"] = "Cam Nine",
            },
        };

        var devices = LadderMerge.Merge(answers);

        Assert.Equal(new[] { "10.0.0.9", "10.0.0.10" }, devices.Select(d => d.Address));
    }

    [Fact]
    public void A_value_keeps_the_probe_that_produced_it()
    {
        var answers = new LadderAnswers
        {
            Ssdp = new[] { ("10.0.0.31", SsdpWithDescription("RECEIPT", "Seiko Epson Corporation", "EPSON TM-T88VI")) },
        };

        var device = Assert.Single(LadderMerge.Merge(answers));
        var model = Assert.Single(device.Values, v => v.Field == "model");

        Assert.Equal(DiscoveryMethod.Ssdp, model.Method);
        Assert.Equal(EvidenceSource.Observed, model.Source);
        Assert.Contains("UPnP description", model.Detail);
    }

    [Fact]
    public void An_answer_with_no_usable_address_is_dropped_rather_than_filed_under_nothing()
    {
        var answers = new LadderAnswers
        {
            WsDiscovery = new[]
            {
                new WsDiscoveryDevice
                {
                    EndpointReference = "urn:uuid:22222222-2222-3333-4444-555555555555",
                    Addresses = Array.Empty<string>(),
                    DeviceClass = WsDiscoveryClass.Printer,
                },
            },
        };

        Assert.Empty(LadderMerge.Merge(answers));
    }
}
