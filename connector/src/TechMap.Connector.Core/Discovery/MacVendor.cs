using System.Globalization;
using System.Reflection;
using TechMap.Connector.Core.Model;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// Who registered a MAC prefix, from the IEEE registry rather than from anyone's memory.
///
/// The table ships with the agent as an embedded resource, generated from the registry file the
/// IEEE publishes, with the date it was downloaded recorded in its own header and in the detail
/// this class puts on every value. That matters: a vendor name that came from a model's memory
/// is exactly the kind of plausible wrong answer a technician repeats to a customer, and the
/// only defence is to read the same list the network card's maker read.
///
/// A vendor is an inference, never an observation. The device did not say who made it; the
/// registry says who owns the prefix.
/// </summary>
public static class MacVendor
{
    /// <summary>Where the table came from and when, as the detail on every value it produces.</summary>
    public const string RegistryNote = "the MAC prefix (IEEE OUI registry, downloaded 2026-12-25)";

    private static readonly Lazy<IReadOnlyDictionary<string, string>> Table = new(Load, isThreadSafe: true);

    /// <summary>How many prefixes the table knows. Exposed so a build can be checked at a glance.</summary>
    public static int KnownPrefixes => Table.Value.Count;

    /// <summary>The organisation that registered the prefix, or null when the registry has no entry.</summary>
    public static string? Lookup(string? mac)
    {
        var prefix = PrefixOf(mac);
        return prefix is null ? null : Table.Value.TryGetValue(prefix, out var vendor) ? vendor : null;
    }

    /// <summary>
    /// The vendor as a value that carries where it came from, or null when the prefix is unknown.
    /// It is <see cref="EvidenceSource.Inferred"/> on purpose: the OUI says who registered the
    /// address block, which is usually the maker and sometimes only the company that bought it.
    /// </summary>
    public static ObservedValue? Value(string? mac)
    {
        var vendor = Lookup(mac);
        return vendor is null
            ? null
            : new ObservedValue
            {
                Field = "vendor",
                Value = vendor,
                Source = EvidenceSource.Inferred,
                Method = DiscoveryMethod.MacOui,
                Detail = RegistryNote,
            };
    }

    /// <summary>The first three bytes of the address, uppercase and without separators.</summary>
    internal static string? PrefixOf(string? mac)
    {
        if (string.IsNullOrWhiteSpace(mac))
        {
            return null;
        }

        var hex = new string(mac!.Where(Uri.IsHexDigit).ToArray()).ToUpperInvariant();
        return hex.Length < 6 ? null : hex[..6];
    }

    private static IReadOnlyDictionary<string, string> Load()
    {
        var assembly = typeof(MacVendor).GetTypeInfo().Assembly;
        var name = assembly.GetManifestResourceNames()
            .FirstOrDefault(resource => resource.EndsWith("oui-registry.csv", StringComparison.OrdinalIgnoreCase));
        if (name is null)
        {
            // A build without the table is a build that names no vendors, which is honest; it is
            // not a build that guesses.
            return new Dictionary<string, string>(StringComparer.Ordinal);
        }

        using var stream = assembly.GetManifestResourceStream(name);
        if (stream is null)
        {
            return new Dictionary<string, string>(StringComparer.Ordinal);
        }

        using var reader = new StreamReader(stream);
        var table = new Dictionary<string, string>(StringComparer.Ordinal);
        while (reader.ReadLine() is { } line)
        {
            if (line.Length == 0 || line[0] == '#')
            {
                continue;
            }

            var separator = line.IndexOf(',');
            if (separator != 6)
            {
                continue;
            }

            var prefix = line[..separator];
            var vendor = line[(separator + 1)..].Trim();
            if (vendor.Length == 0)
            {
                continue;
            }

            table[prefix] = vendor;
        }

        return table;
    }
}
