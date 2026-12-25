using System.Net;
using System.Net.Sockets;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// The ranges an agent is allowed to touch, parsed from the consent.
///
/// This is the one place that decides whether an address may be probed, and it is
/// consulted for every single target rather than once per run: a bug in a loop must not be
/// able to turn into packets sent to a network nobody allowed.
/// </summary>
public sealed class SubnetScope
{
    private readonly List<(byte[] Network, int Prefix)> _ranges = new();

    /// <summary>The largest range a consent may cover; a /22 is 1022 addresses.</summary>
    public const int MaxPrefix = 22;

    public static SubnetScope Parse(IEnumerable<string> cidrs)
    {
        var scope = new SubnetScope();
        foreach (var cidr in cidrs)
        {
            var (address, prefix) = ParseCidr(cidr);
            if (prefix < MaxPrefix)
            {
                throw new ArgumentOutOfRangeException(
                    nameof(cidrs),
                    $"{cidr} is larger than a /{MaxPrefix}; a consent may not cover a range that size.");
            }

            scope._ranges.Add((address, prefix));
        }

        if (scope._ranges.Count == 0)
        {
            throw new ArgumentException("A scope needs at least one range.", nameof(cidrs));
        }

        return scope;
    }

    public static (byte[] Address, int Prefix) ParseCidr(string cidr)
    {
        var parts = cidr.Split('/', 2);
        if (parts.Length != 2 || !IPAddress.TryParse(parts[0], out var address) || !int.TryParse(parts[1], out var prefix))
        {
            throw new FormatException($"'{cidr}' is not a CIDR range.");
        }

        var bytes = address.GetAddressBytes();
        var maxPrefix = bytes.Length * 8;
        if (prefix < 0 || prefix > maxPrefix)
        {
            throw new FormatException($"'{cidr}' has a prefix outside 0..{maxPrefix}.");
        }

        return (bytes, prefix);
    }

    public bool Allows(IPAddress address)
    {
        var candidate = address.GetAddressBytes();
        foreach (var (network, prefix) in _ranges)
        {
            if (candidate.Length != network.Length)
            {
                continue;
            }

            if (InRange(candidate, network, prefix))
            {
                return true;
            }
        }

        return false;
    }

    public bool Allows(string address) => IPAddress.TryParse(address, out var parsed) && Allows(parsed);

    /// <summary>
    /// In one of the ranges, and a usable host address in it: the network and broadcast
    /// addresses are not devices and are never probed, and an address that only falls inside a
    /// range by arithmetic (IPv6 against an IPv4 consent) is not one either.
    /// </summary>
    public bool IsHostAddress(string address) => IPAddress.TryParse(address, out var parsed) && IsHostAddress(parsed);

    public bool IsHostAddress(IPAddress address)
    {
        var candidate = address.GetAddressBytes();
        if (candidate.Length != 4)
        {
            return false;
        }

        var value = ToUInt(candidate);

        foreach (var (network, prefix) in _ranges)
        {
            if (network.Length != 4 || !InRange(candidate, network, prefix))
            {
                continue;
            }

            var networkValue = ToUInt(network);
            var total = 1L << (32 - prefix);
            if (value > networkValue && value < networkValue + total - 1)
            {
                return true;
            }
        }

        return false;
    }

    private static uint ToUInt(byte[] bytes) =>
        ((uint)bytes[0] << 24) | ((uint)bytes[1] << 16) | ((uint)bytes[2] << 8) | bytes[3];

    /// <summary>
    /// Every usable host address in the range, network and broadcast excluded. Bounded by
    /// the prefix cap, so this cannot enumerate something enormous by accident.
    /// </summary>
    public IEnumerable<IPAddress> Hosts()
    {
        foreach (var (network, prefix) in _ranges)
        {
            if (network.Length != 4)
            {
                // IPv6 ranges are reported as present but are not swept: a /64 has more
                // addresses than a run could ever probe, and a scan of one is noise.
                continue;
            }

            var total = 1L << (32 - prefix);
            for (var offset = 1L; offset < total - 1; offset++)
            {
                var bytes = (byte[])network.Clone();
                var value = ((uint)bytes[0] << 24) | ((uint)bytes[1] << 16) | ((uint)bytes[2] << 8) | bytes[3];
                value += (uint)offset;
                yield return new IPAddress(new[]
                {
                    (byte)(value >> 24), (byte)(value >> 16), (byte)(value >> 8), (byte)value,
                });
            }
        }
    }

    private static bool InRange(byte[] candidate, byte[] network, int prefix)
    {
        var fullBytes = prefix / 8;
        for (var index = 0; index < fullBytes; index++)
        {
            if (candidate[index] != network[index])
            {
                return false;
            }
        }

        var remainder = prefix % 8;
        if (remainder == 0)
        {
            return true;
        }

        var mask = (byte)(0xFF << (8 - remainder));
        return (candidate[fullBytes] & mask) == (network[fullBytes] & mask);
    }
}
