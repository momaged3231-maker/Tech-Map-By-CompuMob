using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>What one run did, in terms a technician can check.</summary>
public sealed record DiscoveryRunResult
{
    public required string RunId { get; init; }

    public required DateTimeOffset StartedAt { get; init; }

    public required DateTimeOffset FinishedAt { get; init; }

    public required IReadOnlyList<DiscoveredDevice> Devices { get; init; }

    public required int HostsProbed { get; init; }

    public required int HostsResponding { get; init; }

    public required int Errors { get; init; }

    /// <summary>Addresses that were skipped, and why, so a refusal is never silent.</summary>
    public IReadOnlyList<DiscoveryRefusal> Refusals { get; init; } = Array.Empty<DiscoveryRefusal>();
}

public sealed record DiscoveryRefusal(string Address, string Reason);

/// <summary>
/// One scan of the ranges a consent allows.
///
/// Everything here is decided before a packet is sent: the range check per target, the
/// device cap, the credentials the adapter was built with. The run reports what it could not
/// do as loudly as what it did - a scan that silently covered half a subnet reads as a
/// complete picture, which is the most expensive kind of wrong.
/// </summary>
public sealed class DiscoveryRun
{
    /// <summary>Beyond this a run is not a scan, it is a sweep of somebody's whole network.</summary>
    public const int MaxDevicesPerRun = 2000;

    private readonly SubnetScope _scope;
    private readonly ISnmpWalker _walker;
    private readonly IClock _clock;
    private readonly LadderProbes? _ladder;

    public DiscoveryRun(SubnetScope scope, ISnmpWalker walker, IClock clock, LadderProbes? ladder = null)
    {
        _scope = scope;
        _walker = walker;
        _clock = clock;
        _ladder = ladder;
    }

    public async Task<DiscoveryRunResult> ExecuteAsync(
        IReadOnlyList<string> targets,
        string runId,
        CancellationToken cancellationToken)
    {
        var startedAt = _clock.UtcNow;
        var devices = new List<DiscoveredDevice>();
        var refusals = new List<DiscoveryRefusal>();
        var errors = 0;
        var responding = 0;
        var probed = 0;

        // The ladder runs once for the whole network: the probes are multicast, not per address,
        // and asking each address the same question would be a scan of its own. Per-address
        // probing (ports/HTTP/names) still happens inside the ladder, so only consented targets
        // are passed to it; an out-of-scope address is refused below, never probed here.
        var ladderTargets = targets.Where(_scope.Allows).Take(MaxDevicesPerRun).ToList();
        var found = await RunLadderAsync(ladderTargets, refusals, () => errors++, cancellationToken);

        foreach (var target in targets)
        {
            cancellationToken.ThrowIfCancellationRequested();

            if (!_scope.Allows(target))
            {
                // The consent is the permission. An address outside it is refused, and the
                // refusal travels with the run so nobody wonders why a subnet is missing.
                refusals.Add(new DiscoveryRefusal(target, "outside the consented ranges"));
                continue;
            }

            if (probed >= MaxDevicesPerRun)
            {
                refusals.Add(new DiscoveryRefusal(target, $"run limit of {MaxDevicesPerRun} devices reached"));
                continue;
            }

            probed++;
            try
            {
                var device = await ProbeAsync(target, cancellationToken);
                found.TryGetValue(target, out var ladderDevice);

                if (device is null)
                {
                    if (ladderDevice is null)
                    {
                        continue;
                    }

                    // Nothing answered SNMP, but something answered a probe. It is a device on
                    // this network and it stays on the list, unnamed and unguessed at.
                    responding++;
                    devices.Add(new DiscoveredDevice
                    {
                        DeviceKey = $"addr:{target}",
                        Confidence = IdentityConfidence.AddressOnly,
                        Address = target,
                        Method = ladderDevice.FoundBy.Count > 0 ? ladderDevice.FoundBy[0] : DiscoveryMethod.Icmp,
                        Values = ladderDevice.Values,
                    });
                    continue;
                }

                responding++;
                devices.Add(ladderDevice is null ? device : device with { Values = ladderDevice.Values });
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (SnmpAuthenticationException)
            {
                // A credential problem is a finding, not a crash: every device will fail the
                // same way, and the tray says so in one sentence.
                errors++;
                refusals.Add(new DiscoveryRefusal(target, "the device refused the SNMP credentials"));
            }
            catch (Exception exception)
            {
                errors++;
                refusals.Add(new DiscoveryRefusal(target, $"unreadable: {exception.GetType().Name}"));
            }
        }

        return new DiscoveryRunResult
        {
            RunId = runId,
            StartedAt = startedAt,
            FinishedAt = _clock.UtcNow,
            Devices = devices,
            HostsProbed = probed,
            HostsResponding = responding,
            Errors = errors,
            Refusals = refusals,
        };
    }

    /// <summary>
    /// Runs the ladder over the addresses and files what it found by address. A ladder that
    /// fails is a finding on the run, not a reason to lose the sweep: the sweep is the part that
    /// still works when a network blocks multicast.
    /// </summary>
    private async Task<IReadOnlyDictionary<string, LadderDevice>> RunLadderAsync(
        IReadOnlyList<string> targets,
        List<DiscoveryRefusal> refusals,
        Action countError,
        CancellationToken cancellationToken)
    {
        var found = new Dictionary<string, LadderDevice>(StringComparer.OrdinalIgnoreCase);
        if (_ladder is null)
        {
            return found;
        }

        try
        {
            var answers = await _ladder.CollectAsync(targets, cancellationToken);
            if (answers.CeilingReached)
            {
                // A partial picture that says it is partial. The sweep still ran; the probes did
                // not reach every address, and the run has to carry that.
                refusals.Add(new DiscoveryRefusal(
                    "the discovery probes",
                    $"stopped at the time limit; {answers.AddressesNotAsked} addresses were not asked"));
            }

            foreach (var device in LadderMerge.Merge(answers))
            {
                found[device.Address] = device;
            }
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception)
        {
            countError();
            refusals.Add(new DiscoveryRefusal("the discovery probes", $"could not run: {exception.GetType().Name}"));
        }

        return found;
    }

    /// <summary>
    /// Reads one device. Null means it did not answer SNMP at all, which is not an error:
    /// plenty of addresses in a range belong to printers, cameras or nobody.
    /// </summary>
    private async Task<DiscoveredDevice?> ProbeAsync(string address, CancellationToken cancellationToken)
    {
        IReadOnlyList<SnmpObject> identity;
        try
        {
            identity = await _walker.GetAsync(address, DeviceIdentifier.IdentityOids, cancellationToken);
        }
        catch (SnmpTimeoutException)
        {
            return null;
        }

        if (identity.Count == 0)
        {
            return null;
        }

        var scalars = identity.ToDictionary(item => item.Oid, item => item.Value, StringComparer.Ordinal);

        var interfaceNames = await SafeWalkAsync(address, "1.3.6.1.2.1.31.1.1.1.1", cancellationToken);
        var interfaceMacs = await SafeWalkAsync(address, "1.3.6.1.2.1.2.2.1.6", cancellationToken);
        var interfaceStatus = await SafeWalkAsync(address, "1.3.6.1.2.1.2.2.1.8", cancellationToken);
        var addressTable = await SafeWalkAsync(address, "1.3.6.1.2.1.4.20.1.1", cancellationToken);
        var addressIndexes = await SafeWalkAsync(address, "1.3.6.1.2.1.4.20.1.2", cancellationToken);
        var neighbourChassis = await SafeWalkAsync(address, "1.0.8802.1.1.2.1.4.1.1.5", cancellationToken);
        var neighbourPorts = await SafeWalkAsync(address, "1.0.8802.1.1.2.1.4.1.1.7", cancellationToken);
        var serials = await SafeWalkAsync(address, "1.3.6.1.2.1.47.1.1.1.1.11", cancellationToken);

        var interfaces = BuildInterfaces(interfaceNames, interfaceMacs, interfaceStatus, addressTable, addressIndexes);
        var neighbours = BuildNeighbours(neighbourChassis, neighbourPorts);
        var chassisSerial = serials
            .Select(entry => DeviceIdentifier.Normalise(entry.Value))
            .FirstOrDefault(value => value is not null);

        return DeviceIdentifier.Identify(address, scalars, interfaces, neighbours, chassisSerial);
    }

    /// <summary>
    /// A walk a device may refuse. An old device with no ifXTable is normal, and it must not
    /// turn into a failed device: the interface list is built from whatever exists.
    /// </summary>
    private async Task<IReadOnlyList<SnmpObject>> SafeWalkAsync(
        string address,
        string rootOid,
        CancellationToken cancellationToken)
    {
        try
        {
            return await _walker.WalkAsync(address, rootOid, cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            return Array.Empty<SnmpObject>();
        }
    }

    private static IReadOnlyList<ObservedInterface> BuildInterfaces(
        IReadOnlyList<SnmpObject> names,
        IReadOnlyList<SnmpObject> macs,
        IReadOnlyList<SnmpObject> statuses,
        IReadOnlyList<SnmpObject> addresses,
        IReadOnlyList<SnmpObject> addressIndexes)
    {
        var byIndex = new Dictionary<int, ObservedInterface>();

        ObservedInterface Entry(int index)
        {
            if (byIndex.TryGetValue(index, out var existing))
            {
                return existing;
            }

            var created = new ObservedInterface { Index = index, Name = $"if{index}" };
            byIndex[index] = created;
            return created;
        }

        foreach (var mac in macs)
        {
            var index = LastOidNumber(mac.Oid);
            if (index is not null)
            {
                Entry(index.Value);
            }
        }

        foreach (var status in statuses)
        {
            var index = LastOidNumber(status.Oid);
            if (index is not null)
            {
                Entry(index.Value);
            }
        }

        foreach (var name in names)
        {
            var index = LastOidNumber(name.Oid);
            if (index is null)
            {
                continue;
            }

            var entry = Entry(index.Value);
            byIndex[index.Value] = entry with { Name = name.Value };
        }

        // ipAdEntIfIndex is indexed by the address it belongs to, and ipAdEntAddr is indexed
        // the same way, so the suffix of the OID is the join key.
        var indexByAddress = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var mapping in addressIndexes)
        {
            var suffix = SuffixOf(mapping.Oid, "4.20.1.2.");
            if (suffix is not null && int.TryParse(mapping.Value, out var index))
            {
                indexByAddress[suffix] = index;
            }
        }

        var addressesByIndex = new Dictionary<int, List<string>>();
        foreach (var entry in addresses)
        {
            var suffix = SuffixOf(entry.Oid, "4.20.1.1.");
            if (suffix is null || !indexByAddress.TryGetValue(suffix, out var index))
            {
                continue;
            }

            if (!addressesByIndex.TryGetValue(index, out var list))
            {
                list = new List<string>();
                addressesByIndex[index] = list;
            }

            list.Add(entry.Value);
        }

        foreach (var (index, list) in addressesByIndex)
        {
            var entry = Entry(index);
            byIndex[index] = entry with { Addresses = list };
        }

        foreach (var mac in macs)
        {
            var index = LastOidNumber(mac.Oid);
            if (index is null || !byIndex.TryGetValue(index.Value, out var entry))
            {
                continue;
            }

            byIndex[index.Value] = entry with { Mac = DeviceIdentifier.NormaliseMac(mac.Value) };
        }

        foreach (var status in statuses)
        {
            var index = LastOidNumber(status.Oid);
            if (index is null || !byIndex.TryGetValue(index.Value, out var entry))
            {
                continue;
            }

            byIndex[index.Value] = entry with { OperationalStatus = status.Value };
        }

        return byIndex.Values.OrderBy(entry => entry.Index).ToList();
    }

    private static IReadOnlyList<ObservedNeighbour> BuildNeighbours(
        IReadOnlyList<SnmpObject> chassis,
        IReadOnlyList<SnmpObject> ports)
    {
        var portById = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var port in ports)
        {
            var key = SuffixOf(port.Oid, "4.1.1.7.");
            if (key is not null)
            {
                portById[key] = port.Value;
            }
        }

        var neighbours = new List<ObservedNeighbour>();
        foreach (var entry in chassis)
        {
            var key = SuffixOf(entry.Oid, "4.1.1.5.");
            if (key is null)
            {
                continue;
            }

            neighbours.Add(new ObservedNeighbour
            {
                LocalPort = key,
                RemoteChassisId = entry.Value,
                RemotePortId = portById.TryGetValue(key, out var port) ? port : null,
                Protocol = "lldp",
            });
        }

        return neighbours;
    }

    private static string? SuffixOf(string oid, string marker)
    {
        var position = oid.IndexOf(marker, StringComparison.Ordinal);
        return position < 0 ? null : oid[(position + marker.Length)..];
    }

    private static int? LastOidNumber(string oid)
    {
        var last = oid.Split('.').LastOrDefault();
        return int.TryParse(last, out var value) ? value : null;
    }
}

/// <summary>The clock, injected so a run's timings are testable.</summary>
public interface IClock
{
    DateTimeOffset UtcNow { get; }
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}

/// <summary>The device did not answer in time. A finding, not an error.</summary>
public sealed class SnmpTimeoutException : Exception
{
    public SnmpTimeoutException(string message) : base(message)
    {
    }
}

/// <summary>The device refused the credentials. Every device on the site will, until someone fixes them.</summary>
public sealed class SnmpAuthenticationException : Exception
{
    public SnmpAuthenticationException(string message) : base(message)
    {
    }
}
