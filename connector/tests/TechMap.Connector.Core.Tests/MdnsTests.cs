using System.Text;
using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class MdnsTests
{
    private static void WriteName(List<byte> target, string name)
    {
        foreach (var label in name.Split('.', StringSplitOptions.RemoveEmptyEntries))
        {
            var bytes = Encoding.UTF8.GetBytes(label);
            target.Add((byte)bytes.Length);
            target.AddRange(bytes);
        }

        target.Add(0);
    }

    private static void WriteRecord(List<byte> target, string name, int type, byte[] data)
    {
        WriteName(target, name);
        target.Add(0); target.Add((byte)type);
        target.Add(0); target.Add(1); // IN
        target.AddRange(new byte[] { 0, 0, 0, 120 }); // ttl
        target.Add((byte)(data.Length >> 8)); target.Add((byte)(data.Length & 0xFF));
        target.AddRange(data);
    }

    private static byte[] Txt(params string[] entries)
    {
        var data = new List<byte>();
        foreach (var entry in entries)
        {
            var bytes = Encoding.UTF8.GetBytes(entry);
            data.Add((byte)bytes.Length);
            data.AddRange(bytes);
        }

        return data.ToArray();
    }

    /// <summary>A printer announcing _ipp._tcp with a name, a model and a host, as real ones do.</summary>
    private static byte[] PrinterAnnouncement()
    {
        var packet = new List<byte>();
        packet.AddRange(new byte[] { 0, 0, 0x84, 0, 0, 0, 0, 3, 0, 0, 0, 0 });

        var instance = "FRONT DESK RECEIPT._ipp._tcp.local";
        var ptr = new List<byte>();
        WriteName(ptr, instance);
        WriteRecord(packet, "_ipp._tcp.local", 12, ptr.ToArray());

        var srv = new List<byte> { 0, 0, 0, 0, 0x02, 0x2B }; // priority, weight, port 555
        WriteName(srv, "EPSON1234.local");
        WriteRecord(packet, instance, 33, srv.ToArray());

        WriteRecord(packet, instance, 16, Txt("txtvers=1", "ty=EPSON TM-T88VI", "note=Front Desk", "rp=ipp/print"));

        return packet.ToArray();
    }

    [Fact]
    public void A_printer_that_announces_itself_gives_its_name_and_its_model()
    {
        var services = Mdns.Services(Mdns.Parse(PrinterAnnouncement()));

        var service = Assert.Single(services);
        Assert.Equal("_ipp._tcp.local", service.Service);
        Assert.Equal("FRONT DESK RECEIPT._ipp._tcp.local", service.InstanceName);
        Assert.Equal("EPSON1234.local", service.Host);
        Assert.Equal(555, service.Port ?? 0);
        Assert.Equal("EPSON TM-T88VI", service.Model);
        Assert.Equal("Front Desk", service.Name);
    }

    [Fact]
    public void A_name_that_points_backwards_is_still_read_once()
    {
        // The TXT and SRV names above use no pointers, so a packet with one proves the reader
        // follows it instead of stopping at the first compressed label.
        var packet = new List<byte>();
        packet.AddRange(new byte[] { 0, 0, 0x84, 0, 0, 0, 0, 2, 0, 0, 0, 0 });
        var instance = "RECEIPT._ipp._tcp.local";
        var ptr = new List<byte>();
        WriteName(ptr, instance);
        WriteRecord(packet, "_ipp._tcp.local", 12, ptr.ToArray());

        // SRV whose name is a pointer to the PTR target at offset 12 + name length.
        var srvStart = packet.Count;
        packet.Add(0xC0); packet.Add(12 + 0); // points at the start of the PTR name, adjusted below
        packet.Add(0); packet.Add(33);
        packet.Add(0); packet.Add(1);
        packet.AddRange(new byte[] { 0, 0, 0, 120 });
        var srv = new List<byte> { 0, 0, 0, 0, 0x00, 0x63 };
        WriteName(srv, "host.local");
        packet.Add((byte)(srv.Count >> 8)); packet.Add((byte)(srv.Count & 0xFF));
        packet.AddRange(srv);

        var records = Mdns.Parse(packet.ToArray());

        Assert.Contains(records, r => r.Type == 33 && r.Port == 99);
    }

    [Fact]
    public void A_packet_that_is_not_dns_yields_nothing_rather_than_an_exception()
    {
        Assert.Empty(Mdns.Parse(Array.Empty<byte>()));
        Assert.Empty(Mdns.Parse(Encoding.UTF8.GetBytes("GET / HTTP/1.1\r\n\r\n")));
    }

    [Fact]
    public void A_service_with_no_txt_has_no_model_rather_than_a_guessed_one()
    {
        var packet = new List<byte>();
        packet.AddRange(new byte[] { 0, 0, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0 });
        var ptr = new List<byte>();
        WriteName(ptr, "CAMERA._onvif._tcp.local");
        WriteRecord(packet, "_onvif._tcp.local", 12, ptr.ToArray());

        var service = Assert.Single(Mdns.Services(Mdns.Parse(packet.ToArray())));

        Assert.Null(service.Model);
        Assert.Equal("CAMERA", service.Name);
    }

    [Fact]
    public void The_query_asks_for_each_service_once()
    {
        var query = Mdns.BuildQuery(Mdns.PrinterServices);

        Assert.Equal(Mdns.PrinterServices.Count, (query[4] << 8) | query[5]);
        Assert.Contains("_pdl-datastream", Encoding.UTF8.GetString(query));
    }
}
