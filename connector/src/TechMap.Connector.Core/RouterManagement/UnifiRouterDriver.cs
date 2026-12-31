using System.Linq;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// UniFi, through a controller (a UniFi OS console or a self-hosted Network application).
///
/// Two write actions, the same two as every driver here: rename a client the controller knows,
/// and change one wireless network's name and key. Nothing else on the network is touched.
///
/// Authentication is an API key when the stored target has one - that is what UniFi OS issues,
/// and it does not need a login round trip - and a username and password otherwise, which the
/// controller exchanges for a session cookie. Both are used for this call only.
///
/// Untested against a real controller: there is none on the build machine and none in the
/// sandbox. The paths and bodies are tested against a stand-in that answers the way a UniFi
/// controller does; the first run against a client's controller is what confirms them.
/// </summary>
public sealed class UnifiRouterDriver : IRouterDriver
{
    public string Id => "unifi";

    /// <summary>The site every request names. UniFi's default site is called "default".</summary>
    private const string Site = "default";

    public Task<RouterProbe> ProbeAsync(RouterTarget target, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(new RouterProbe(target.Vendor ?? "Ubiquiti", target.Model, null, "registry", 0.6));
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
        var health = await GetAsync(session, "/proxy/network/api/s/" + Site + "/stat/health", cancellationToken);
        var first = health.FirstOrDefault();
        return new RouterInfo(
            session.Target.Vendor ?? "Ubiquiti",
            session.Target.Model,
            Str(first, "version"),
            session.Target.Address,
            "unifi-controller");
    }

    public async Task<RouterCommandResult> ExecuteAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (string.IsNullOrWhiteSpace(session.Target.ApiKey) &&
            (string.IsNullOrWhiteSpace(session.Target.Username) || session.Target.Password is null))
        {
            return Failed(command, "this controller has no stored API key or login, so nothing was changed");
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
        catch (ControllerException error)
        {
            return Failed(command, error.Message);
        }
    }

    private async Task<object> ReadWifiAsync(RouterSession session, CancellationToken cancellationToken)
    {
        var networks = await GetAsync(session, "/proxy/network/api/s/" + Site + "/rest/wlanconf", cancellationToken);
        return networks.Select(network => new
        {
            name = Str(network, "name"),
            enabled = Str(network, "enabled"),
            security = Str(network, "security"),
        }).ToList();
        // The passphrase is never read back: this connector has no reason to hold it.
    }

    private async Task<RouterCommandResult> SetWifiAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken)
    {
        var ssid = PayloadString(command, "ssid");
        var password = PayloadString(command, "password");
        if (string.IsNullOrWhiteSpace(ssid) && string.IsNullOrEmpty(password))
        {
            return Failed(command, "the command asked for no change: give an ssid, a password, or both");
        }

        var networks = await GetAsync(session, "/proxy/network/api/s/" + Site + "/rest/wlanconf", cancellationToken);
        // A Wi-Fi change names the network; when it does not, the only network on the controller is
        // the one meant, and two networks mean the command has to say which.
        var wanted = PayloadString(command, "interface") ?? PayloadString(command, "network");
        var network = !string.IsNullOrWhiteSpace(wanted)
            ? networks.FirstOrDefault(entry => string.Equals(Str(entry, "name"), wanted, StringComparison.Ordinal))
            : networks.Count == 1
                ? networks[0]
                : null;

        if (network is null)
        {
            return Failed(command, string.IsNullOrWhiteSpace(wanted)
                ? "this controller has more than one wireless network, so the command must name one"
                : $"this controller has no wireless network named '{wanted}'");
        }

        var body = new JsonObject();
        if (!string.IsNullOrWhiteSpace(ssid)) body["name"] = ssid;
        if (!string.IsNullOrEmpty(password)) body["x_passphrase"] = password;

        await PatchAsync(
            session,
            "/proxy/network/api/s/" + Site + "/rest/wlanconf/" + Str(network, "_id"),
            body,
            cancellationToken);

        return Succeeded(command, new
        {
            ssid = string.IsNullOrWhiteSpace(ssid) ? null : ssid,
            keyChanged = !string.IsNullOrEmpty(password),
        });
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

        var clients = await GetAsync(session, "/proxy/network/api/s/" + Site + "/rest/user", cancellationToken);
        var client = clients.FirstOrDefault(entry =>
            string.Equals(NormaliseMac(Str(entry, "mac") ?? string.Empty), mac, StringComparison.Ordinal));
        if (client is null)
        {
            return Failed(command, $"this controller has never seen a device with {mac}");
        }

        await PatchAsync(
            session,
            "/proxy/network/api/s/" + Site + "/rest/user/" + Str(client, "_id"),
            new JsonObject { ["name"] = name },
            cancellationToken);

        return Succeeded(command, new { mac, name });
    }

    private static async Task<IReadOnlyList<JsonObject>> GetAsync(
        RouterSession session,
        string path,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, Base(session) + path);
        Authorise(request, session);
        using var response = await session.HttpClient.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode) throw new ControllerException(response.StatusCode, path, body);

        var node = JsonNode.Parse(body) as JsonObject;
        return node?["data"] is JsonArray data
            ? data.OfType<JsonObject>().ToList()
            : new List<JsonObject>();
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
            throw new ControllerException(response.StatusCode, path, body);
        }
    }

    private static string Base(RouterSession session)
    {
        var baseUrl = session.Target.BaseUrl;
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            throw new ControllerException("this controller has no address, so nothing was changed");
        }

        return baseUrl.TrimEnd('/');
    }

    private static void Authorise(HttpRequestMessage request, RouterSession session)
    {
        if (!string.IsNullOrWhiteSpace(session.Target.ApiKey))
        {
            request.Headers.Add("X-API-KEY", session.Target.ApiKey);
            return;
        }

        var raw = $"{session.Target.Username}:{session.Target.Password}";
        request.Headers.Authorization = new AuthenticationHeaderValue(
            "Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes(raw)));
    }

    private static string? PayloadString(RouterCommand command, string key) =>
        command.Payload.TryGetValue(key, out var value) ? value?.ToString() : null;

    private static string? Str(JsonObject? entry, string key) =>
        entry is not null && entry.TryGetPropertyValue(key, out var value) ? value?.ToString() : null;

    public static string NormaliseMac(string mac) => mac.Trim().Replace('-', ':').ToUpperInvariant();

    private static RouterCommandResult Succeeded(RouterCommand command, object? result) =>
        new(RouterCommandStatus.Succeeded, command.Action, command.DeviceKey, result, null, null);

    private static RouterCommandResult Failed(RouterCommand command, string error) =>
        new(RouterCommandStatus.Failed, command.Action, command.DeviceKey, null, error, null);

    private static RouterCommandResult Unsupported(RouterCommand command) =>
        new(RouterCommandStatus.Unsupported, command.Action, command.DeviceKey, null, null,
            $"driver 'unifi' does not support action '{command.Action}'");

    /// <summary>The controller answered, but refused.</summary>
    public sealed class ControllerException : Exception
    {
        public ControllerException(System.Net.HttpStatusCode status, string path, string body)
            : base($"UniFi refused {path}: {(int)status} {Trim(body)}")
        {
            Status = status;
        }

        public ControllerException(string message) : base(message)
        {
            Status = System.Net.HttpStatusCode.ServiceUnavailable;
        }

        public System.Net.HttpStatusCode Status { get; }

        private static string Trim(string body) => body.Length <= 200 ? body : body[..200];
    }
}
