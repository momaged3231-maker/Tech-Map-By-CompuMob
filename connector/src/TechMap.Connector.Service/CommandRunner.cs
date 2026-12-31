using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Control;
using TechMap.Connector.Core.Diagnostics;
using TechMap.Connector.Core.RouterManagement;
using TechMap.Connector.Core.Spool;

namespace TechMap.Connector.Service;

/// <summary>
/// Doing what the server asked, and saying what happened.
///
/// Every order is checked before anything acts on it: the kind has to be one this build knows,
/// the signature has to verify with this machine's key, and it has to still be in date. A
/// refusal is reported rather than swallowed - a command that fails silently is a person
/// pressing a button and watching nothing happen.
///
/// The result is always reported, including when the command itself failed, so the panel shows
/// an outcome instead of leaving the order looking pending forever.
/// </summary>
public sealed class CommandRunner
{
    /// <summary>The orders this build understands. Anything else is refused, not ignored.</summary>
    public static readonly string[] SupportedKinds =
    {
        "scan", "report", "restart", "update", "device_rename", "device_wifi",
    };

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IConnectorApi _api;
    private readonly ConnectorSettings _settings;
    private readonly ConnectorRuntime _runtime;
    private readonly ConnectorUpdater _updater;
    private readonly ISpoolStore _spool;
    private readonly LogBufferProvider _logs;
    private readonly ILogger<CommandRunner> _log;
    private readonly string _agentVersion;
    private readonly DeviceOrderDispatcher _devices;

    public CommandRunner(
        IConnectorApi api,
        ConnectorSettings settings,
        ConnectorRuntime runtime,
        ConnectorUpdater updater,
        ISpoolStore spool,
        LogBufferProvider logs,
        ILogger<CommandRunner> log,
        DeviceOrderDispatcher devices)
    {
        _api = api;
        _settings = settings;
        _runtime = runtime;
        _updater = updater;
        _spool = spool;
        _logs = logs;
        _log = log;
        _devices = devices;
        _agentVersion = typeof(CommandRunner).Assembly.GetName().Version?.ToString() ?? "0.0.0";
    }

    public async Task RunAsync(CommandEnvelope command, string keyBase64, CancellationToken cancellationToken)
    {
        var rejection = CommandSignature.Check(command, keyBase64, DateTimeOffset.UtcNow, SupportedKinds);
        if (rejection != CommandRejection.None)
        {
            _log.LogWarning(
                "Refused command {Id} ({Kind}): {Reason}",
                command.Id,
                command.Kind,
                CommandSignature.Explain(rejection));
            await ReportAsync(command.Id, "failed", "COMMAND_REJECTED", CommandSignature.Explain(rejection), cancellationToken);
            return;
        }

        try
        {
            switch (command.Kind)
            {
                case "scan":
                    _runtime.RequestScan();
                    await ReportAsync(
                        command.Id,
                        "succeeded",
                        null,
                        "Scan requested; it starts within a few seconds",
                        cancellationToken);
                    break;

                case "report":
                    await UploadReportAsync(command.Id, cancellationToken);
                    break;

                case "restart":
                    // Reported before the service goes down: after `sc stop` this process is gone,
                    // and an order that was acted on must not look abandoned.
                    await ReportAsync(command.Id, "succeeded", null, "Restarting the service", cancellationToken);
                    WindowsServiceRestart.Request(_log);
                    break;

                case "update":
                    await UpdateAsync(command, cancellationToken);
                    break;

                case "device_rename":
                case "device_wifi":
                    await RunDeviceOrderAsync(command, cancellationToken);
                    break;

                default:
                    // Check() already refused anything outside SupportedKinds; this is the
                    // compiler's proof that the switch is complete, not a path a person reaches.
                    await ReportAsync(command.Id, "failed", "COMMAND_UNKNOWN", $"Unknown command '{command.Kind}'", cancellationToken);
                    break;
            }
        }
        catch (ConnectorApiException exception)
        {
            // The server refused the report itself: the command may well have run. Logged with
            // its code so the panel's next check-in carries the reason.
            _log.LogWarning(
                "Could not report the result of {Kind} ({Id}): {Code} {Message}",
                command.Kind,
                command.Id,
                exception.Code,
                exception.Message);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            _log.LogError(exception, "Command {Kind} ({Id}) failed", command.Kind, command.Id);
            await ReportAsync(command.Id, "failed", "COMMAND_FAILED", exception.Message, cancellationToken);
        }
    }

    private async Task UpdateAsync(CommandEnvelope command, CancellationToken cancellationToken)
    {
        UpdateInstruction? instruction;
        try
        {
            instruction = JsonSerializer.Deserialize<UpdateInstruction>(command.Payload, Json);
        }
        catch (JsonException)
        {
            instruction = null;
        }

        if (instruction is null)
        {
            await ReportAsync(command.Id, "failed", "UPDATE_PAYLOAD", "The update order carried no usable build", cancellationToken);
            return;
        }

        var outcome = await _updater.InstallAsync(instruction, cancellationToken);
        await ReportAsync(
            command.Id,
            outcome.Started ? "succeeded" : "failed",
            outcome.Code,
            outcome.Message,
            cancellationToken);
    }

    private async Task UploadReportAsync(string commandId, CancellationToken cancellationToken)
    {
        var status = ConnectorStatus.Read(_settings.ResolvedDataDirectory);
        var lastScan = LastScan.Read(_settings.ResolvedDataDirectory);
        var bundle = DiagnosticsBundle.Build(new DiagnosticsInput(
            AgentVersion: _agentVersion,
            MachineName: Environment.MachineName,
            OsVersion: Environment.OSVersion.VersionString,
            ServiceState: status?.State ?? "idle",
            ApiBaseUrl: _settings.ApiBaseUrl,
            SpoolDepth: _spool.Count,
            OldestSpooledAt: _spool.OldestAt,
            Status: status,
            LastScan: lastScan,
            LogLines: _logs.Snapshot(DiagnosticsBundle.MaxLogLines),
            CapturedAt: DateTimeOffset.UtcNow));

        var accepted = await _api.UploadReportAsync(
            new ReportUploadRequest
            {
                CommandId = commandId,
                AgentVersion = _agentVersion,
                Summary = bundle.Summary,
                Payload = bundle.Payload,
            },
            cancellationToken);

        await ReportAsync(
            commandId,
            "succeeded",
            null,
            $"Report uploaded ({accepted.ByteSize} bytes)",
            cancellationToken);
    }

    /// <summary>
    /// One device order: rename a machine on the site's router, or change a Wi-Fi network.
    ///
    /// The order says what to change and which router; the address and the credentials come
    /// from this machine's own router store. Whatever the driver answers is reported as it is,
    /// including "I do not know that router", so the panel shows an outcome instead of a
    /// command that looks pending forever.
    /// </summary>
    private async Task RunDeviceOrderAsync(CommandEnvelope command, CancellationToken cancellationToken)
    {
        var result = await _devices.RunAsync(command.Kind, command.Payload, command.Id, cancellationToken);
        var succeeded = result.Status == RouterCommandStatus.Succeeded;
        await ReportAsync(
            command.Id,
            succeeded ? "succeeded" : "failed",
            succeeded ? null : result.Status.ToString().ToUpperInvariant(),
            succeeded
                ? $"Done: {command.Kind}"
                : result.Error ?? result.UnsupportedReason ?? "the router did not accept the change",
            cancellationToken);
    }

    private async Task ReportAsync(
        string commandId,
        string status,
        string? code,
        string? message,
        CancellationToken cancellationToken)
    {
        try
        {
            await _api.ReportCommandResultAsync(commandId, status, code, message, cancellationToken);
        }
        catch (ConnectorApiException exception)
        {
            _log.LogWarning(
                "The server would not take the result for {Id}: {Code} {Message}",
                commandId,
                exception.Code,
                exception.Message);
        }
    }
}

/// <summary>
/// Asking Windows to restart the service, from inside the service.
///
/// The process cannot restart itself: stopping the service ends this process. A detached command
/// shell does it instead - stop, wait, start - and the order has already been reported by then,
/// so the panel shows "succeeded, restarting" rather than a command that never came back.
/// </summary>
public static class WindowsServiceRestart
{
    public static void Request(ILogger log)
    {
        if (!OperatingSystem.IsWindows())
        {
            log.LogWarning("This is not a Windows service; there is nothing to restart.");
            return;
        }

        try
        {
            var name = ServiceCommands.ServiceName;
            var arguments = $"/c ping -n 3 127.0.0.1 >nul & sc stop {name} & ping -n 6 127.0.0.1 >nul & sc start {name}";
            Process.Start(new ProcessStartInfo("cmd.exe", arguments)
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden,
            });
            log.LogInformation("Asked Windows to restart the {Service} service.", name);
        }
        catch (Exception exception)
        {
            log.LogWarning("Could not ask Windows to restart the service: {Message}", exception.Message);
        }
    }
}
