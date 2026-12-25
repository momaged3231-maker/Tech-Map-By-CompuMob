using System.Security.Cryptography;
using System.Text;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Service;

/// <summary>
/// Turning a run into the observation batch the API takes.
///
/// One observation per fact, each with a key derived from the run, the device and the field,
/// so a retried batch is a no-op on the server rather than a duplicate fact. Interface and
/// neighbour observations carry the device key, which is how the server attaches them to the
/// right candidate.
/// </summary>
public static class Observations
{
    public static ObservationBatch From(DiscoveryRunResult result, string? consentId)
    {
        var observations = new List<Observation>();

        foreach (var device in result.Devices)
        {
            observations.Add(new Observation
            {
                ObservationKey = Key(result.RunId, device.DeviceKey, "device", "identity"),
                Kind = "device",
                DeviceKey = device.DeviceKey,
                ObservedAt = result.FinishedAt,
                Fields = new Dictionary<string, string?>
                {
                    ["sysName"] = device.SysName,
                    ["sysDescr"] = device.SysDescr,
                    ["sysObjectId"] = device.SysObjectId,
                    ["chassisSerial"] = device.ChassisSerial,
                    ["vendor"] = device.Vendor,
                    ["model"] = device.Model,
                    ["confidence"] = device.Confidence.ToString(),
                    // The evidence behind the claim: which address, which MAC, whether the
                    // device answered a ping, and how the agent came to know it at all. A
                    // device found only in the ARP cache is a different claim from one that
                    // answered SNMP, and the review screen has to be able to say which.
                    ["mac"] = device.Mac,
                    ["answeredIcmp"] = device.AnsweredIcmp is null
                        ? null
                        : device.AnsweredIcmp.Value ? "true" : "false",
                    ["discoveryMethod"] = MethodName(device.Method),
                },
                Source = new ObservationSource(
                    device.Address,
                    device.Method == DiscoveryMethod.Snmp ? "2c" : "none",
                    device.SysObjectId,
                    MethodName(device.Method)),
            });

            foreach (var iface in device.Interfaces)
            {
                observations.Add(new Observation
                {
                    ObservationKey = Key(result.RunId, device.DeviceKey, "interface", iface.Index.ToString()),
                    Kind = "interface",
                    DeviceKey = device.DeviceKey,
                    ObservedAt = result.FinishedAt,
                    Fields = new Dictionary<string, string?>
                    {
                        ["index"] = iface.Index.ToString(),
                        ["name"] = iface.Name,
                        ["mac"] = iface.Mac,
                        ["operStatus"] = iface.OperationalStatus,
                        ["addresses"] = iface.Addresses.Count == 0 ? null : string.Join(",", iface.Addresses),
                    },
                });
            }

            foreach (var neighbour in device.Neighbours)
            {
                observations.Add(new Observation
                {
                    ObservationKey = Key(result.RunId, device.DeviceKey, "neighbour", neighbour.LocalPort),
                    Kind = "neighbour",
                    DeviceKey = device.DeviceKey,
                    ObservedAt = result.FinishedAt,
                    Fields = new Dictionary<string, string?>
                    {
                        ["localPort"] = neighbour.LocalPort,
                        ["remoteChassisId"] = neighbour.RemoteChassisId,
                        ["remotePortId"] = neighbour.RemotePortId,
                        ["remoteSysName"] = neighbour.RemoteSysName,
                        ["protocol"] = neighbour.Protocol,
                    },
                });
            }
        }

        return new ObservationBatch
        {
            // The server files a run under the run report's runId, and the observations route
            // is keyed by that. BatchId stays what it is: the idempotency key for the batch.
            RunId = result.RunId,
            BatchId = $"{result.RunId}-{consentId ?? "no-consent"}",
            Observations = observations,
        };
    }

    private static string MethodName(DiscoveryMethod method) => method switch
    {
        DiscoveryMethod.Arp => "arp",
        DiscoveryMethod.Icmp => "icmp",
        DiscoveryMethod.IcmpAndArp => "icmp+arp",
        _ => "snmp",
    };

    private static string Key(string runId, string deviceKey, string kind, string field)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes($"{runId}|{deviceKey}|{kind}|{field}"));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
