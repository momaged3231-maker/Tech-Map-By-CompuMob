using System.Linq;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// MikroTik RouterOS 7 and later, over its REST API.
///
/// Two write actions only, both narrow: renaming a device (the comment on the DHCP lease that
/// carries its MAC address) and changing one wireless network's SSID and key. It does not touch
/// addresses, pools, firewall rules or anything else on the router, because the narrow surface
/// is what keeps a bug here from reconfiguring a client's network.
///
/// Untested against a real RouterOS. There is no router on the build machine and none in the
/// sandbox; what the tests cover is the exact requests this driver sends, against a stand-in
/// HTTP handler. The first run against a client's router is what confirms it.
/// </summary>
public sealed class MikrotikRouterDriver : IRouterDriver
{
    public string Id => "mikrotik-routeros";

    public Task<RouterProbe> ProbeAsync(RouterTarget target, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        // The registry row already carries vendor and model from discovery; a probe would need
        // credentials this call does not have. Confidence stays low for that reason.
        return Task.FromResult(new RouterProbe(target.Vendor, target.Model, null, "registry", 0.6));
    }

    public Task<RouterCapabilities> GetCapabilitiesAsync(RouterSession session, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(RouterCapabilities.From(
            RouterCapability.InfoRead,
            RouterCapability.WifiRead,
            RouterCapability.WifiWrite,
            RouterCapability.DeviceRename));
    }

    public async Task<RouterInfo> GetInfoAsync(RouterSession session, CancellationToken cancellationToken = default)
    {
        var resource = await GetAsync(session, "/rest/system/resource", cancellationToken);
        var first = First(resource);
        return new RouterInfo(
            session.Target.Vendor ?? "MikroTik",
            Str(first, "board-name") ?? session.Target.Model,
            Str(first, "version"),
            Str(first, "architecture-name"),
            "routeros-rest");
    }

    public async Task<RouterCommandResult> ExecuteAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (string.IsNullOrWhiteSpace(session.Target.Username) || session.Target.Password is null)
        {
            return Failed(command, "this router has no stored credentials, so nothing was changed");
        }

        try
        {
            return command.Action switch
            {
                RouterCommandAction.InfoGet => Succeeded(command, await GetInfoAsync(session, cancellationToken)),
                RouterCommandAction.WifiGet => Succeeded(command, await ReadWifiAsync(session, cancellationToken)),
                RouterCommandAction.WifiSet => await SetWifiAsync(command, session, cancellationToken),
                RouterCommandAction.DeviceRename => await RenameAsync(command, session, cancellationToken),
                _ => Unsupported(command),
            };
        }
        catch (RouterOsException error)
        {
            return Failed(command, error.Message);
        }
    }

    private async Task<object> ReadWifiAsync(RouterSession session, CancellationToken cancellationToken)
    {
        var interfaces = await GetAsync(session, "/rest/interface/wireless", cancellationToken);
        var result = new List<object>();
        foreach (var entry in interfaces)
        {
            result.Add(new
            {
                name = Str(entry, "name"),
                ssid = Str(entry, "ssid"),
                securityProfile = Str(entry, "security-profile"),
            });
        }

        // The key itself is never read back: there is no reason for this connector to hold it.
        return result;
    }

    private async Task<RouterCommandResult> SetWifiAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken)
    {
        var ssid = PayloadString(command, "ssid");
        var password = PayloadString(command, "password");
        var wanted = PayloadString(command, "interface");

        if (string.IsNullOrWhiteSpace(ssid) && string.IsNullOrEmpty(password))
        {
            return Failed(command, "the command asked for no change: give an ssid, a password, or both");
        }

        var interfaces = await GetAsync(session, "/rest/interface/wireless", cancellationToken);
        var chosen = ChooseWireless(interfaces, wanted);
        if (chosen is null)
        {
            return Failed(command, string.IsNullOrWhiteSpace(wanted)
                ? "this router has more than one wireless interface, so the command must name one"
                : $"this router has no wireless interface named '{wanted}'");
        }

        if (!string.IsNullOrWhiteSpace(ssid))
        {
            await PatchAsync(
                session,
                $"/rest/interface/wireless/{EntryId(chosen)}",
                new JsonObject { ["ssid"] = ssid },
                cancellationToken);
        }

        if (!string.IsNullOrEmpty(password))
        {
            var profileName = Str(chosen, "security-profile") ?? "default";
            var profiles = await GetAsync(session, "/rest/interface/wireless/security-profiles", cancellationToken);
            var profile = profiles.FirstOrDefault(entry =>
                string.Equals(Str(entry, "name"), profileName, StringComparison.Ordinal));
            if (profile is null)
            {
                return Failed(command, $"this router has no security profile named '{profileName}'");
            }

            await PatchAsync(
                session,
                $"/rest/interface/wireless/security-profiles/{EntryId(profile)}",
                new JsonObject { ["wpa2-pre-shared-key"] = password },
                cancellationToken);
        }

        return Succeeded(command, new { ssid = string.IsNullOrWhiteSpace(ssid) ? null : ssid, keyChanged = !string.IsNullOrEmpty(password) });
    }

    private async Task<RouterCommandResult> RenameAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken)
    {
        var mac = NormaliseMac(PayloadString(command, "mac") ?? string.Empty);
        var name = PayloadString(command, "name");
        if (mac.Length == 0) return Failed(command, "the command carries no MAC address to find the device by");
        if (string.IsNullOrWhiteSpace(name)) return Failed(command, "the command carries no new name");

        var leases = await GetAsync(session, "/rest/ip/dhcp-server/lease", cancellationToken);
        var lease = leases.FirstOrDefault(entry =>
            string.Equals(NormaliseMac(Str(entry, "mac-address") ?? string.Empty), mac, StringComparison.Ordinal));
        if (lease is null)
        {
            return Failed(command, $"this router has no DHCP lease for {mac}, so there is nothing to rename");
        }

        await PatchAsync(
            session,
            $"/rest/ip/dhcp-server/lease/{EntryId(lease)}",
            new JsonObject { ["comment"] = name },
            cancellationToken);

        return Succeeded(command, new { mac, name });
    }

    private static JsonObject? ChooseWireless(IReadOnlyList<JsonObject> interfaces, string? wanted)
    {
        if (!string.IsNullOrWhiteSpace(wanted))
        {
            return interfaces.FirstOrDefault(entry =>
                string.Equals(Str(entry, "name"), wanted, StringComparison.Ordinal));
        }

        return interfaces.Count == 1 ? interfaces[0] : null;
    }

    private static async Task<IReadOnlyList<JsonObject>> GetAsync(RouterSession session, string path, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, Base(session) + path);
        Authorise(request, session);
        using var response = await session.HttpClient.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode) throw new RouterOsException(response.StatusCode, path, body);

        var node = JsonNode.Parse(body) as JsonArray;
        if (node is null) return Array.Empty<JsonObject>();
        return node.OfType<JsonObject>().ToList();
    }

    private static async Task PatchAsync(
        RouterSession session,
        string path,
        JsonObject payload,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Patch, Base(session) + path)
        {
            Content = new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json"),
        };
        Authorise(request, session);
        using var response = await session.HttpClient.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new RouterOsException(response.StatusCode, path, body);
        }
    }

    private static string Base(RouterSession session)
    {
        var baseUrl = session.Target.BaseUrl;
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            throw new RouterOsException("this router has no address, so nothing was changed");
        }

        return baseUrl.TrimEnd('/');
    }

    private static void Authorise(HttpRequestMessage request, RouterSession session)
    {
        var raw = $"{session.Target.Username}:{session.Target.Password}";
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes(raw)));
    }

    /// <summary>
    /// RouterOS ids look like `*2`, and its REST API expects that in the path as it is. Escaping
    /// it turns the `*` into %2A, which RouterOS answers with a 404 - found by the test here.
    /// </summary>
    private static string EntryId(JsonObject entry) => Str(entry, ".id") ?? string.Empty;

    private static string? PayloadString(RouterCommand command, string key) =>
        command.Payload.TryGetValue(key, out var value) ? value?.ToString() : null;

    private static RouterCommandResult Succeeded(RouterCommand command, object? result) =>
        new(RouterCommandStatus.Succeeded, command.Action, command.DeviceKey, result, null, null);

    private static RouterCommandResult Failed(RouterCommand command, string error) =>
        new(RouterCommandStatus.Failed, command.Action, command.DeviceKey, null, error, null);

    private static RouterCommandResult Unsupported(RouterCommand command) =>
        new(RouterCommandStatus.Unsupported, command.Action, command.DeviceKey, null, null,
            $"driver 'mikrotik-routeros' does not support action '{command.Action}'");

    private static JsonObject? First(IReadOnlyList<JsonObject> rows) => rows.Count > 0 ? rows[0] : null;

    private static string? Str(JsonObject? entry, string key) =>
        entry is not null && entry.TryGetPropertyValue(key, out var value) ? value?.ToString() : null;

    /// <summary>RouterOS writes MAC addresses in upper case with colons; compare them in one form.</summary>
    public static string NormaliseMac(string mac) =>
        mac.Trim().Replace('-', ':').ToUpperInvariant();

    /// <summary>RouterOS answered, but refused. The message carries the status and its detail.</summary>
    public sealed class RouterOsException : Exception
    {
        public RouterOsException(System.Net.HttpStatusCode status, string path, string body)
            : base($"RouterOS refused {path}: {(int)status} {Trim(body)}")
        {
            Status = status;
        }

        public RouterOsException(string message) : base(message)
        {
            Status = System.Net.HttpStatusCode.ServiceUnavailable;
        }

        public System.Net.HttpStatusCode Status { get; }

        private static string Trim(string body) =>
            body.Length <= 200 ? body : body[..200];
    }
}
