using System.Collections.Concurrent;
using System.Net;
using System.Text.RegularExpressions;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>How the agent came to know an address is a device.</summary>
public enum DiscoveryMethod
{
    /// <summary>An SNMP identity read.</summary>
    Snmp = 0,

    /// <summary>Only the ARP cache named it: it is on the wire, but it did not answer us.</summary>
    Arp = 1,

    /// <summary>It answered ICMP and nothing else.</summary>
    Icmp = 2,

    /// <summary>It answered ICMP and the ARP cache gave its MAC.</summary>
    IcmpAndArp = 3,

    /// <summary>WS-Discovery: the SOAP probe Windows and most network printers answer on UDP 3702.</summary>
    WsDiscovery = 4,

    /// <summary>
    /// ONVIF discovery: the camera body on the same UDP 3702. It is its own probe with its own
    /// parser on purpose, so a camera and a printer can never be read as each other.
    /// </summary>
    Onvif = 5,

    /// <summary>SSDP M-SEARCH, and the description document it points at.</summary>
    Ssdp = 6,

    /// <summary>mDNS / DNS-SD: a service announcement that carries a name and often a model.</summary>
    Mdns = 7,

    /// <summary>A port answered. Evidence that something is there, never proof of what it is.</summary>
    PortProbe = 8,

    /// <summary>A PTR record named it.</summary>
    ReverseDns = 9,

    /// <summary>A NetBIOS name query named it.</summary>
    NetBios = 10,

    /// <summary>The title of the device's own web page.</summary>
    HttpTitle = 11,

    /// <summary>The vendor half of its MAC address.</summary>
    MacOui = 12,
}

/// <summary>One line of the machine's ARP/neighbour cache.</summary>
public sealed record ArpEntry(string Address, string? Mac);

/// <summary>
/// What a sweep found at one address, before anything is asked of the device itself.
///
/// This is the point of the sweep: a printer, a phone, a camera or a router that has never
/// spoken SNMP in its life is still a device on this network, and it belongs on the list.
/// </summary>
public sealed record SweepCandidate(string Address, string? Mac, bool AnsweredIcmp);

/// <summary>The two things a sweep needs from the operating system, and nothing else.</summary>
public interface IHostSweeper
{
    Task<bool> PingAsync(string address, CancellationToken cancellationToken);

    Task<IReadOnlyList<ArpEntry>> ReadArpTableAsync(CancellationToken cancellationToken);
}

public sealed record SweepResult(
    IReadOnlyList<SweepCandidate> Candidates,
    int Probed,
    int AnsweredIcmp,
    int ArpEntries,
    int Failures);

/// <summary>
/// Turning a ping result and an ARP table into candidates.
///
/// Pure, so it can be tested without a network: the range filter, the network and broadcast
/// addresses, and the merge of "answered ICMP" with "was in the ARP cache" are all decided
/// here, and the run reports the same answer every time it is given the same two inputs.
/// </summary>
public static class SweepCandidates
{
    public static IReadOnlyList<SweepCandidate> Build(
        SubnetScope scope,
        IEnumerable<ArpEntry> arpEntries,
        IEnumerable<string> icmpAnswered)
    {
        var macByAddress = new Dictionary<string, string?>(StringComparer.Ordinal);

        foreach (var entry in arpEntries)
        {
            // The consent is the permission, for the cache as much as for a probe: an entry
            // outside the ranges is not ours to report.
            if (!scope.IsHostAddress(entry.Address))
            {
                continue;
            }

            macByAddress[entry.Address] = entry.Mac;
        }

        var answered = new HashSet<string>(StringComparer.Ordinal);
        foreach (var address in icmpAnswered)
        {
            if (scope.IsHostAddress(address))
            {
                answered.Add(address);
            }
        }

        var addresses = new SortedSet<string>(macByAddress.Keys, AddressOrder.Instance);
        addresses.UnionWith(answered);

        return addresses
            .Select(address => new SweepCandidate(
                address,
                macByAddress.TryGetValue(address, out var mac) ? mac : null,
                answered.Contains(address)))
            .ToList();
    }

    /// <summary>Numeric address order, so a run's list reads like a network, not like a dictionary.</summary>
    private sealed class AddressOrder : IComparer<string>
    {
        public static readonly AddressOrder Instance = new();

        public int Compare(string? x, string? y)
        {
            var left = IPAddress.TryParse(x, out var a) ? a : null;
            var right = IPAddress.TryParse(y, out var b) ? b : null;
            if (left is null || right is null)
            {
                return string.CompareOrdinal(x, y);
            }

            var leftBytes = left.GetAddressBytes();
            var rightBytes = right.GetAddressBytes();
            if (leftBytes.Length != rightBytes.Length)
            {
                return leftBytes.Length.CompareTo(rightBytes.Length);
            }

            for (var index = 0; index < leftBytes.Length; index += 1)
            {
                var difference = leftBytes[index].CompareTo(rightBytes[index]);
                if (difference != 0)
                {
                    return difference;
                }
            }

            return 0;
        }
    }
}

/// <summary>
/// The ping pass, then the ARP cache.
///
/// The order matters: echoing first puts the answers into the ARP cache, so the table read
/// afterwards knows the MAC of everything that replied as well as everything that was already
/// talking. It is bounded by the two settings a customer can change - how many probes run at
/// once, and how many leave the machine per second - because a sweep that ignores them is a
/// load test on somebody's network.
/// </summary>
public sealed class HostSweep
{
    private readonly SubnetScope _scope;
    private readonly IHostSweeper _sweeper;
    private readonly int _maxConcurrent;
    private readonly int _maxPacketsPerSecond;
    private readonly object _pace = new();
    private DateTimeOffset _nextLaunch = DateTimeOffset.UtcNow;

    public HostSweep(SubnetScope scope, IHostSweeper sweeper, int maxConcurrent, int maxPacketsPerSecond)
    {
        _scope = scope;
        _sweeper = sweeper;
        _maxConcurrent = Math.Max(1, maxConcurrent);
        _maxPacketsPerSecond = Math.Max(1, maxPacketsPerSecond);
    }

    public async Task<SweepResult> ExecuteAsync(IEnumerable<string> targets, CancellationToken cancellationToken)
    {
        var addresses = targets
            .Where(_scope.IsHostAddress)
            .Distinct(StringComparer.Ordinal)
            .Take(DiscoveryRun.MaxDevicesPerRun)
            .ToList();

        var answered = new ConcurrentDictionary<string, byte>(StringComparer.Ordinal);
        var failures = 0;
        using var gate = new SemaphoreSlim(_maxConcurrent);
        var inFlight = new List<Task>(addresses.Count);

        foreach (var address in addresses)
        {
            cancellationToken.ThrowIfCancellationRequested();
            await PaceAsync(cancellationToken);
            await gate.WaitAsync(cancellationToken);

            inFlight.Add(Task.Run(
                async () =>
                {
                    try
                    {
                        if (await _sweeper.PingAsync(address, cancellationToken))
                        {
                            answered.TryAdd(address, 0);
                        }
                    }
                    catch (OperationCanceledException)
                    {
                        throw;
                    }
                    catch (Exception)
                    {
                        // An address that cannot be probed is an address that did not answer.
                        // The run reports how many, so a network that drops everything is not
                        // mistaken for an empty one.
                        Interlocked.Increment(ref failures);
                    }
                    finally
                    {
                        gate.Release();
                    }
                },
                cancellationToken));
        }

        await Task.WhenAll(inFlight);

        var arp = await _sweeper.ReadArpTableAsync(cancellationToken);
        var candidates = SweepCandidates.Build(_scope, arp, answered.Keys);

        return new SweepResult(candidates, addresses.Count, answered.Count, arp.Count, failures);
    }

    /// <summary>Spaces the probes out so the machine never sends more than the setting allows.</summary>
    private async Task PaceAsync(CancellationToken cancellationToken)
    {
        DateTimeOffset waitUntil;
        lock (_pace)
        {
            var now = DateTimeOffset.UtcNow;
            if (_nextLaunch < now)
            {
                _nextLaunch = now;
            }

            waitUntil = _nextLaunch;
            _nextLaunch = _nextLaunch.AddMilliseconds(1000.0 / _maxPacketsPerSecond);
        }

        var delay = waitUntil - DateTimeOffset.UtcNow;
        if (delay > TimeSpan.Zero)
        {
            await Task.Delay(delay, cancellationToken);
        }
    }
}

/// <summary>
/// Reading the machine's own ARP table.
///
/// The text `arp -a` prints is the same information as the IP helper API and needs no
/// marshalling of a Windows struct, but it is translated: the column headings differ per
/// Windows language. So nothing here matches a heading. A line is an entry when it contains an
/// IPv4 address and a MAC-48 address, which is true in every language Windows ships.
/// </summary>
public static class ArpTableParser
{
    public static IReadOnlyList<ArpEntry> Parse(string output)
    {
        var entries = new List<ArpEntry>();
        if (string.IsNullOrWhiteSpace(output))
        {
            return entries;
        }

        foreach (var line in output.Split('\n'))
        {
            var address = FindIPv4(line);
            if (address is null)
            {
                continue;
            }

            entries.Add(new ArpEntry(address, FindMac(line)));
        }

        return entries;
    }

    private static string? FindIPv4(string line)
    {
        // An entry line starts with its address; a heading line starts with a word. That holds
        // in every language Windows ships, which is why nothing here looks for a heading.
        var trimmed = line.TrimStart();
        if (trimmed.Length == 0)
        {
            return null;
        }

        var end = trimmed.IndexOfAny(new[] { ' ', '\t', '\r' });
        var token = end < 0 ? trimmed : trimmed[..end];

        return IPAddress.TryParse(token, out var parsed) &&
               parsed.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork
            ? token
            : null;
    }

    private static readonly Regex MacPattern = new(
        "(?<![0-9A-Fa-f])(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}(?![0-9A-Fa-f])",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private static string? FindMac(string line)
    {
        var match = MacPattern.Match(line);
        if (!match.Success)
        {
            return null;
        }

        var digits = match.Value.Replace("-", string.Empty).Replace(":", string.Empty);
        return Normalise(digits);
    }

    private static string Normalise(string twelveHexDigits)
    {
        var parts = new string[6];
        for (var index = 0; index < 6; index += 1)
        {
            parts[index] = twelveHexDigits.Substring(index * 2, 2).ToLowerInvariant();
        }

        return string.Join(':', parts);
    }
}
