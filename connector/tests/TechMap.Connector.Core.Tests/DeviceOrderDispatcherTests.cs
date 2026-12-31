using System.Text.Json;
using TechMap.Connector.Core.RouterManagement;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The step between a queued order and a driver: which router, which action, what values.
///
/// Tested with a stand-in store and a driver that records what it was asked to do, so the
/// assertions are about the mapping and the refusals - not about a real router, which is not
/// here.
/// </summary>
public sealed class DeviceOrderDispatcherTests
{
    [Fact]
    public async Task A_rename_becomes_a_rename_on_the_named_router()
    {
        var driver = new RecordingDriver();
        var dispatcher = Dispatcher(driver, target: Router("router-1"));

        var result = await dispatcher.RunAsync(
            "device_rename",
            Json(new { deviceKey = "router-1", mac = "AA:BB:CC:DD:EE:01", name = "Cashier PC" }),
            "idem-1");

        Assert.Equal(RouterCommandStatus.Succeeded, result.Status);
        Assert.Equal(RouterCommandAction.DeviceRename, driver.LastCommand!.Action);
        Assert.Equal("AA:BB:CC:DD:EE:01", driver.LastCommand.Payload["mac"]);
        Assert.Equal("Cashier PC", driver.LastCommand.Payload["name"]);
    }

    [Fact]
    public async Task A_wifi_order_carries_the_new_values_and_nothing_else()
    {
        var driver = new RecordingDriver();
        var dispatcher = Dispatcher(driver, target: Router("router-1"));

        await dispatcher.RunAsync(
            "device_wifi",
            Json(new { deviceKey = "router-1", ssid = "Guest", password = "new-wifi-secret", @interface = "wlan1" }),
            "idem-2");

        Assert.Equal(RouterCommandAction.WifiSet, driver.LastCommand!.Action);
        Assert.Equal("Guest", driver.LastCommand.Payload["ssid"]);
        Assert.Equal("new-wifi-secret", driver.LastCommand.Payload["password"]);
        Assert.Equal("wlan1", driver.LastCommand.Payload["interface"]);
    }

    [Fact]
    public async Task A_router_the_store_does_not_know_is_an_outcome_not_an_exception()
    {
        var driver = new RecordingDriver();
        var dispatcher = Dispatcher(driver, target: null);

        var result = await dispatcher.RunAsync(
            "device_rename",
            Json(new { deviceKey = "router-9", mac = "AA:BB:CC:DD:EE:01", name = "x" }),
            "idem-3");

        Assert.Equal(RouterCommandStatus.NotFound, result.Status);
        Assert.Null(driver.LastCommand);
    }

    [Fact]
    public async Task An_order_with_no_router_or_no_change_is_refused_with_a_reason()
    {
        var driver = new RecordingDriver();
        var dispatcher = Dispatcher(driver, target: Router("router-1"));

        var noRouter = await dispatcher.RunAsync("device_wifi", Json(new { ssid = "Guest" }), "idem-4");
        var noChange = await dispatcher.RunAsync("device_wifi", Json(new { deviceKey = "router-1" }), "idem-5");

        Assert.Equal(RouterCommandStatus.Failed, noRouter.Status);
        Assert.Contains("which router", noRouter.Error);
        Assert.Equal(RouterCommandStatus.Failed, noChange.Status);
        Assert.Contains("no change", noChange.Error);
        Assert.Null(driver.LastCommand);
    }

    [Fact]
    public async Task An_unreadable_payload_is_refused_rather_than_thrown()
    {
        var dispatcher = Dispatcher(new RecordingDriver(), target: Router("router-1"));
        var result = await dispatcher.RunAsync("device_rename", "not json", "idem-6");
        Assert.Equal(RouterCommandStatus.Failed, result.Status);
    }

    private static string Json(object value) => JsonSerializer.Serialize(value);

    private static RouterTarget Router(string deviceKey) => new(
        deviceKey, "192.168.88.1", null, "MikroTik", "hEX", "https://192.168.88.1", "recording");

    private static DeviceOrderDispatcher Dispatcher(RecordingDriver driver, RouterTarget? target)
    {
        RouterDriverRegistry.Register(driver);
        return new DeviceOrderDispatcher(new OneRouterStore(target));
    }

    private sealed class OneRouterStore : IRouterTargetStore
    {
        private readonly RouterTarget? _target;
        public OneRouterStore(RouterTarget? target) => _target = target;
        public RouterTarget? Find(string deviceKey) =>
            _target is not null && _target.DeviceKey == deviceKey ? _target : null;
        public IReadOnlyList<RouterTarget> All() => _target is null ? Array.Empty<RouterTarget>() : new[] { _target };
    }

    /// <summary>A driver that records the command and succeeds, so the mapping is what is tested.</summary>
    private sealed class RecordingDriver : IRouterDriver
    {
        public string Id => "recording";
        public RouterCommand? LastCommand { get; private set; }

        public Task<RouterProbe> ProbeAsync(RouterTarget target, CancellationToken cancellationToken = default) =>
            Task.FromResult(new RouterProbe(null, null, null, "test", 1));

        public Task<RouterCapabilities> GetCapabilitiesAsync(RouterSession session, CancellationToken cancellationToken = default) =>
            Task.FromResult(RouterCapabilities.From(
                RouterCapability.InfoRead, RouterCapability.WifiWrite, RouterCapability.DeviceRename));

        public Task<RouterInfo> GetInfoAsync(RouterSession session, CancellationToken cancellationToken = default) =>
            Task.FromResult(new RouterInfo(null, null, null, null, "test"));

        public Task<RouterCommandResult> ExecuteAsync(RouterCommand command, RouterSession session, CancellationToken cancellationToken = default)
        {
            LastCommand = command;
            return Task.FromResult(new RouterCommandResult(
                RouterCommandStatus.Succeeded, command.Action, command.DeviceKey, null, null, null));
        }
    }
}
