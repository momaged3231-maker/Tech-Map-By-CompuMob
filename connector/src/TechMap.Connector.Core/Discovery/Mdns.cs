using System.Text;

namespace TechMap.Connector.Core.Discovery;

/// <summary>One resource record out of an mDNS packet, before anything is joined up.</summary>
public sealed record MdnsRecord
{
    /// <summary>The name the record is about: a service type, or an instance of one.</summary>
    public required string Name { get; init; }

    /// <summary>The record type number: 12 PTR, 16 TXT, 33 SRV.</summary>
    public required int Type { get; init; }

    /// <summary>For a PTR, the instance name it points at.</summary>
    public string? Target { get; init; }

    /// <summary>For an SRV, the host it runs on and the port.</summary>
    public string? Host { get; init; }

    public int? Port { get; init; }

    /// <summary>For a TXT, the key/value pairs the device published, verbatim.</summary>
    public IReadOnlyDictionary<string, string>? Text { get; init; }
}

/// <summary>A service a device announced, with the name and model its TXT records carried.</summary>
public sealed record MdnsService
{
    /// <summary>The service type, for example "_ipp._tcp.local".</summary>
    public required string Service { get; init; }

    /// <summary>The instance name the device chose, which is usually its name to a person.</summary>
    public required string InstanceName { get; init; }

    public string? Host { get; init; }

    public int? Port { get; init; }

    public IReadOnlyDictionary<string, string> Text { get; init; } = new Dictionary<string, string>();

    /// <summary>The model the device published in its own TXT record, when it published one.</summary>
    public string? Model => Lookup("ty") ?? Lookup("product") ?? Lookup("mdl");

    /// <summary>The name a person would use, preferring the one the device published.</summary>
    public string Name => Lookup("ty") is not null && Lookup("note") is not null
        ? $"{Lookup("note")}"
        : InstanceName.Split('.')[0];

    private string? Lookup(string key) =>
        Text.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value) ? value : null;
}

/// <summary>
/// mDNS / DNS-SD: how most network printers, and a good number of cameras, announce themselves
/// without being asked. The answer to a PTR question for "_ipp._tcp.local" names an instance;
/// the SRV and TXT records for that instance carry the host, the port and usually the model.
///
/// This reads the packet and joins the records. It does not decide what a device is beyond what
/// the device itself published.
/// </summary>
public static class Mdns
{
    private const int TypePtr = 12;
    private const int TypeTxt = 16;
    private const int TypeSrv = 33;

    /// <summary>The services worth asking for when looking for printers and print queues.</summary>
    public static readonly IReadOnlyList<string> PrinterServices = new[]
    {
        "_ipp._tcp.local",
        "_ipps._tcp.local",
        "_printer._tcp.local",
        "_pdl-datastream._tcp.local",
    };

    /// <summary>A query packet asking for the given service types.</summary>
    public static byte[] BuildQuery(IReadOnlyList<string> services)
    {
        var body = new List<byte>();
        var header = new byte[]
        {
            0, 0, // no id: mDNS answers are matched by name
            0, 0, // standard query
            0, (byte)services.Count,
            0, 0, 0, 0, 0, 0,
        };
        body.AddRange(header);
        foreach (var service in services)
        {
            WriteName(body, service);
            body.Add(0); body.Add(TypePtr);   // PTR
            body.Add(0); body.Add(1);         // IN, which is also the cache-flush-off class in a query
        }

        return body.ToArray();
    }

    /// <summary>
    /// Reads every record in a packet. A packet that is not a DNS answer yields nothing rather
    /// than an exception: a scan sees stray traffic and does not stop for it.
    /// </summary>
    public static IReadOnlyList<MdnsRecord> Parse(byte[] packet)
    {
        if (packet is null || packet.Length < 12)
        {
            return Array.Empty<MdnsRecord>();
        }

        var questions = (packet[4] << 8) | packet[5];
        var answers = (packet[6] << 8) | packet[7];
        var authority = (packet[8] << 8) | packet[9];
        var additional = (packet[10] << 8) | packet[11];

        var offset = 12;
        for (var i = 0; i < questions; i++)
        {
            ReadName(packet, ref offset);
            offset += 4; // type and class
            if (offset > packet.Length)
            {
                return Array.Empty<MdnsRecord>();
            }
        }

        var records = new List<MdnsRecord>();
        var total = answers + authority + additional;
        for (var i = 0; i < total; i++)
        {
            var name = ReadName(packet, ref offset);
            if (offset + 10 > packet.Length)
            {
                break;
            }

            var type = (packet[offset] << 8) | packet[offset + 1];
            offset += 8; // type, class, ttl
            var length = (packet[offset] << 8) | packet[offset + 1];
            offset += 2;
            if (offset + length > packet.Length)
            {
                break;
            }

            var recordEnd = offset + length;
            switch (type)
            {
                case TypePtr:
                    records.Add(new MdnsRecord { Name = name, Type = type, Target = ReadName(packet, ref offset) });
                    break;
                case TypeSrv:
                    if (length >= 7)
                    {
                        var port = (packet[offset + 4] << 8) | packet[offset + 5];
                        offset += 6;
                        var host = ReadName(packet, ref offset);
                        records.Add(new MdnsRecord { Name = name, Type = type, Host = host, Port = port });
                    }
                    break;
                case TypeTxt:
                    records.Add(new MdnsRecord { Name = name, Type = type, Text = ReadText(packet, offset, length) });
                    break;
            }

            // Every record ends where its length said, whatever was read inside it.
            offset = recordEnd;
        }

        return records;
    }

    /// <summary>
    /// Joins the records into the services they describe. A PTR names an instance; the SRV and
    /// TXT for that instance fill in the host, the port and the model. A record with no PTR
    /// behind it is still reported, under the name it gave itself.
    /// </summary>
    public static IReadOnlyList<MdnsService> Services(IReadOnlyList<MdnsRecord> records)
    {
        var services = new List<MdnsService>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var pointer in records.Where(r => r.Type == TypePtr && r.Target is not null))
        {
            var instance = pointer.Target!;
            if (!seen.Add(instance))
            {
                continue;
            }

            var srv = records.FirstOrDefault(r => r.Type == TypeSrv && r.Name.Equals(instance, StringComparison.OrdinalIgnoreCase));
            var txt = records.FirstOrDefault(r => r.Type == TypeTxt && r.Name.Equals(instance, StringComparison.OrdinalIgnoreCase));
            services.Add(new MdnsService
            {
                Service = pointer.Name,
                InstanceName = instance,
                Host = srv?.Host,
                Port = srv?.Port,
                Text = txt?.Text ?? new Dictionary<string, string>(),
            });
        }

        return services;
    }

    private static string ReadName(byte[] data, ref int offset)
    {
        var labels = new List<string>();
        var position = offset;
        var jumped = false;
        var jumps = 0;

        while (position < data.Length)
        {
            var length = data[position];
            if (length == 0)
            {
                position++;
                break;
            }

            if ((length & 0xC0) == 0xC0)
            {
                if (position + 1 >= data.Length || ++jumps > 16)
                {
                    break;
                }

                var pointer = ((length & 0x3F) << 8) | data[position + 1];
                if (!jumped)
                {
                    offset = position + 2;
                }

                jumped = true;
                position = pointer;
                continue;
            }

            if (position + 1 + length > data.Length)
            {
                break;
            }

            labels.Add(Encoding.UTF8.GetString(data, position + 1, length));
            position += 1 + length;
        }

        if (!jumped)
        {
            offset = position;
        }

        return string.Join('.', labels);
    }

    private static Dictionary<string, string> ReadText(byte[] data, int offset, int length)
    {
        var text = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var position = offset;
        var end = offset + length;
        while (position < end)
        {
            var size = data[position];
            position++;
            if (position + size > end)
            {
                break;
            }

            var entry = Encoding.UTF8.GetString(data, position, size);
            position += size;
            var separator = entry.IndexOf('=');
            if (separator <= 0)
            {
                continue;
            }

            var key = entry[..separator];
            var value = entry[(separator + 1)..];
            if (!text.ContainsKey(key))
            {
                text[key] = value;
            }
        }

        return text;
    }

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
}
