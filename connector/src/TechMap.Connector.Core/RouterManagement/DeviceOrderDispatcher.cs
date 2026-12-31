using System.Text.Json;

namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// Turns a queued device order into a router command and runs it.
///
/// The order carries the change and the router's device key. This class finds that router in
/// the local store, which is where the address and the credentials live, and hands the driver
/// a command with no secrets in it beyond the value being set.
///
/// A kind this class does not know, a payload it cannot read, or a router the store has never
/// heard of are all answered with a result, never with an exception: the connector's job is to
/// report what happened, and "I do not know that router" is an outcome the panel can show.
/// </summary>
public sealed class DeviceOrderDispatcher
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IRouterTargetStore _store;
    private readonly RouterCommandExecutor _executor;

    public DeviceOrderDispatcher(IRouterTargetStore store, RouterCommandExecutor? executor = null)
    {
        _store = store;
        _executor = executor ?? new RouterCommandExecutor();
    }

    public static bool Handles(string kind) => kind is "device_rename" or "device_wifi";

    public async Task<RouterCommandResult> RunAsync(
        string kind,
        string payloadJson,
        string idempotencyKey,
        CancellationToken cancellationToken = default)
    {
        if (!Handles(kind))
        {
            return new RouterCommandResult(
                RouterCommandStatus.Unsupported,
                RouterCommandAction.InfoGet,
                string.Empty,
                null,
                null,
                $"'{kind}' is not a device order this connector knows");
        }

        DeviceOrderPayload? payload;
        try
        {
            payload = JsonSerializer.Deserialize<DeviceOrderPayload>(payloadJson, Json);
        }
        catch (JsonException)
        {
            payload = null;
        }

        var action = kind == "device_rename" ? RouterCommandAction.DeviceRename : RouterCommandAction.WifiSet;
        if (payload is null || string.IsNullOrWhiteSpace(payload.DeviceKey))
        {
            return new RouterCommandResult(
                RouterCommandStatus.Failed,
                action,
                string.Empty,
                null,
                "the order did not say which router it is for",
                null);
        }

        var values = new Dictionary<string, object?>();
        if (action == RouterCommandAction.DeviceRename)
        {
            if (string.IsNullOrWhiteSpace(payload.Mac) || string.IsNullOrWhiteSpace(payload.Name))
            {
                return new RouterCommandResult(
                    RouterCommandStatus.Failed, action, payload.DeviceKey, null,
                    "the order needs a MAC address and a new name", null);
            }
            values["mac"] = payload.Mac;
            values["name"] = payload.Name;
        }
        else
        {
            if (string.IsNullOrWhiteSpace(payload.Ssid) && string.IsNullOrEmpty(payload.Password))
            {
                return new RouterCommandResult(
                    RouterCommandStatus.Failed, action, payload.DeviceKey, null,
                    "the order asked for no change", null);
            }
            if (!string.IsNullOrWhiteSpace(payload.Ssid)) values["ssid"] = payload.Ssid;
            if (!string.IsNullOrEmpty(payload.Password)) values["password"] = payload.Password;
            if (!string.IsNullOrWhiteSpace(payload.Interface)) values["interface"] = payload.Interface;
        }

        var command = new RouterCommand(action, payload.DeviceKey, idempotencyKey, values, DateTimeOffset.UtcNow);
        return await _executor.ExecuteAsync(command, _store.Find, cancellationToken);
    }

    private sealed class DeviceOrderPayload
    {
        public string? DeviceKey { get; set; }
        public string? Mac { get; set; }
        public string? Name { get; set; }
        public string? Ssid { get; set; }
        public string? Password { get; set; }
        public string? Interface { get; set; }
    }
}
