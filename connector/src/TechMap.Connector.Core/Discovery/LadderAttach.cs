using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// Folds what the ladder found into what the sweep and SNMP already had.
///
/// Two rules, and they are the whole point of the ladder:
///
/// A device the sweep could not see is still a device. A receipt printer that answers nothing
/// but a port, a camera that only speaks mDNS - those are the devices the old run dropped, and
/// they come back here as devices with an address, no identity, and the evidence they earned.
///
/// A device keeps every value it had. Nothing is replaced by a weaker probe: the ladder's values
/// are added beside the SNMP ones, each carrying where it came from.
/// </summary>
public static class LadderAttach
{
    public static List<DiscoveredDevice> Apply(
        IReadOnlyList<DiscoveredDevice> devices,
        IReadOnlyList<LadderDevice> found)
    {
        var byAddress = devices.ToDictionary(device => device.Address, StringComparer.OrdinalIgnoreCase);
        var result = new List<DiscoveredDevice>(devices);

        foreach (var ladderDevice in found)
        {
            if (byAddress.TryGetValue(ladderDevice.Address, out var existing))
            {
                var index = result.IndexOf(existing);
                if (index < 0)
                {
                    continue;
                }

                var replaced = existing with { Values = existing.Values.Concat(ladderDevice.Values).ToList() };
                result[index] = replaced;
                byAddress[ladderDevice.Address] = replaced;
                continue;
            }

            // Nothing the sweep or SNMP found, and something the ladder did.
            var created = new DiscoveredDevice
            {
                DeviceKey = $"addr:{ladderDevice.Address}",
                Confidence = IdentityConfidence.AddressOnly,
                Address = ladderDevice.Address,
                Method = ladderDevice.FoundBy.Count > 0 ? ladderDevice.FoundBy[0] : DiscoveryMethod.Icmp,
                Values = ladderDevice.Values,
            };

            result.Add(created);
            byAddress[created.Address] = created;
        }

        return result;
    }
}
