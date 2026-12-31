using System.Linq;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// TP-Link Omada, through a controller, using its published Open API.
///
/// One write action today: rename a client the controller has seen. The Open API has a single
/// documented call for it - `PATCH /openapi/v1/{omadacId}/sites/{siteId}/clients/{MAC}/name` -
/// and it takes a client id and secret for a token rather than a login.
///
/// The Wi-Fi change is **not** implemented here. On Omada the SSID is not one field: the
/// controller's own API takes the whole SSID object back (its `pskSetting` block and the rest),
/// through a different authentication scheme from the Open API, and an SSID has both a WLAN id
/// and an SSID id. Writing that from documentation, with no controller to test against, would
/// be guessing at a client's live wireless configuration. The driver therefore reports
/// `Unsupported` for it, which is the framework's honest answer, and the screen shows that
/// rather than a change that did not happen.
///
/// Untested against a real controller: there is none on the build machine or in the sandbox.
/// </summary>
public sealed class OmadaRouterDriver : IRouterDriver
{
    public string Id => "omada";

    public Task<RouterProbe> ProbeAsync(RouterTarget target, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(new RouterProbe(target.Vendor ?? "TP-Link", target.Model, null, "registry", 0.6));
    }

    public Task<RouterCapabilities> GetCapabilitiesAsync(RouterSession session, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        // Rename only. Wi-Fi is deliberately absent until it can be built and tested against a
        // real controller, and a capability a driver does not claim is one the executor refuses.
        return Task.FromResult(RouterCapabilities.From(
            RouterCapability.InfoRead,
            RouterCapability.DeviceRename));
    }

    public Task<RouterInfo> GetInfoAsync(RouterSession session, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return Task.FromResult(new RouterInfo(
            session.Target.Vendor ?? "TP-Link",
            session.Target.Model,
            null,
            session.Target.Address,
            "omada-openapi"));
    }

    public async Task<RouterCommandResult> ExecuteAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        return command.Action switch
        {
            RouterCommandAction.InfoGet => Succeeded(command, await GetInfoAsync(session, cancellationToken)),
            RouterCommandAction.DeviceRename => await RenameAsync(command, session, cancellationToken),
            RouterCommandAction.WifiSet or RouterCommandAction.WifiGet => new RouterCommandResult(
                RouterCommandStatus.Unsupported,
                command.Action,
                command.DeviceKey,
                null,
                null,
                "the Omada driver does not change Wi-Fi yet: it needs the controller's own SSID call, and there is no controller here to confirm it against"),
            _ => Unsupported(command),
        };
    }

    private async Task<RouterCommandResult> RenameAsync(
        RouterCommand command,
        RouterSession session,
        CancellationToken cancellationToken)
    {
        var mac = PayloadString(command, "mac") ?? string.Empty;
        var name = PayloadString(command, "name");
        if (NormaliseMac(mac).Length == 0) return Failed(command, "the command carries no MAC address to find the device by");
        if (string.IsNullOrWhiteSpace(name)) return Failed(command, "the command carries no new name");

        var controllerId = session.Target.ControllerId;
        var siteId = session.Target.SiteId;
        if (string.IsNullOrWhiteSpace(controllerId) || string.IsNullOrWhiteSpace(siteId))
        {
            return Failed(command, "this controller's entry has no controllerId and siteId, which its API needs");
        }
        if (string.IsNullOrWhiteSpace(session.Target.Username) || session.Target.Password is null)
        {
            return Failed(command, "this controller has no stored client id and secret, so nothing was changed");
        }

        var token = await TokenAsync(session, controllerId, cancellationToken);
        // Omada's path wants the MAC in upper case with dashes.
        var path = $"/openapi/v1/{controllerId}/sites/{siteId}/clients/{NormaliseMac(mac).Replace(':', '-')}/name";

        using var request = new HttpRequestMessage(HttpMethod.Patch, Base(session) + path)
        {
            Content = new StringContent(
                new JsonObject { ["name"] = name }.ToJsonString(),
                Encoding.UTF8,
                "application/json"),
        };
        request.Headers.TryAddWithoutValidation("Authorization", $"AccessToken={token}");

        using var response = await session.HttpClient.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode) throw new ControllerException(response.StatusCode, path, body);

        var code = JsonNode.Parse(body) as JsonObject;
        var errorCode = code?["errorCode"]?.ToString();
        if (!string.IsNullOrEmpty(errorCode) && errorCode != "0")
        {
            // -41011 is Omada's "no such client in this site", which is worth saying in words.
            var reason = errorCode == "-41011"
                ? $"this controller's site has never seen a device with {NormaliseMac(mac)}"
                : $"Omada refused the rename (errorCode {errorCode})";
            return Failed(command, reason);
        }

        return Succeeded(command, new { mac = NormaliseMac(mac), name });
    }

    /// <summary>
    /// An access token from the client id and secret, which is how the Open API authenticates.
    /// It is asked for once per command and never stored.
    /// </summary>
    private static async Task<string> TokenAsync(
        RouterSession session,
        string controllerId,
        CancellationToken cancellationToken)
    {
        var path = "/openapi/authorize/token?grant_type=client_credentials";
        using var request = new HttpRequestMessage(HttpMethod.Post, Base(session) + path)
        {
            Content = new StringContent(
                new JsonObject
                {
                    ["omadacId"] = controllerId,
                    ["client_id"] = session.Target.Username,
                    ["client_secret"] = session.Target.Password,
                }.ToJsonString(),
                Encoding.UTF8,
                "application/json"),
        };

        using var response = await session.HttpClient.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode) throw new ControllerException(response.StatusCode, path, body);

        var token = (JsonNode.Parse(body) as JsonObject)?["result"]?["accessToken"]?.ToString();
        if (string.IsNullOrWhiteSpace(token))
        {
            throw new ControllerException("the Omada controller did not return an access token");
        }
        return token;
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

    private static string? PayloadString(RouterCommand command, string key) =>
        command.Payload.TryGetValue(key, out var value) ? value?.ToString() : null;

    public static string NormaliseMac(string mac) => mac.Trim().Replace('-', ':').ToUpperInvariant();

    private static RouterCommandResult Succeeded(RouterCommand command, object? result) =>
        new(RouterCommandStatus.Succeeded, command.Action, command.DeviceKey, result, null, null);

    private static RouterCommandResult Failed(RouterCommand command, string error) =>
        new(RouterCommandStatus.Failed, command.Action, command.DeviceKey, null, error, null);

    private static RouterCommandResult Unsupported(RouterCommand command) =>
        new(RouterCommandStatus.Unsupported, command.Action, command.DeviceKey, null, null,
            $"driver 'omada' does not support action '{command.Action}'");

    public sealed class ControllerException : Exception
    {
        public ControllerException(System.Net.HttpStatusCode status, string path, string body)
            : base($"Omada refused {path}: {(int)status} {Trim(body)}")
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
