using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.Extensions.Logging;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Control;
using TechMap.Connector.Core.RouterManagement;
using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Spool;
using TechMap.Connector.Service;
using TechMap.Connector.Snmp;

// The SCM service name the installer registers and the tray/UI look for. The event-log source
// keeps the readable spaced name (registered/displayed separately).
const string ServiceName = ServiceCommands.ServiceName;
const string EventLogSourceName = "TechMap Connector";

// Setting the SNMP credentials is a local act, done once by a technician in a console, and
// handled before the host is built so that writing a community string never starts the
// service. There is no server route that hands one over: §3 and §13 of the spec say the API
// never receives a community string and cannot ask for one.
if (args.Length > 0 && string.Equals(args[0], "snmp-config", StringComparison.OrdinalIgnoreCase))
{
    return SnmpConfigCommand.Run(args[1..]);
}

// Enrolling this machine: the one time it talks to the API without a token. Also handled
// before the host is built, so a person can enrol without the service running.
if (args.Length > 0 && string.Equals(args[0], "enroll", StringComparison.OrdinalIgnoreCase))
{
    return await EnrollCommand.RunAsync(args[1..]);
}

var builder = Host.CreateApplicationBuilder(args);

// The last few hundred lines this agent wrote, kept so a diagnostic report can carry them.
// A Windows service has no console, and the event log is not something the server can read.
var logBuffer = new LogBufferProvider();
builder.Logging.AddProvider(logBuffer);

// The spec puts the connector's settings in its data directory (settings.json, §5.4), so they
// survive an upgrade of the program folder; the host reads appsettings.json beside the exe by
// default. Both are read, with settings.json last so it wins where the two overlap. Without
// this, a file written where the spec says would have been ignored by the service that needs it.
var defaultDataDirectory = Environment.ExpandEnvironmentVariables(@"%ProgramData%\TechMap\Connector");
builder.Configuration.AddJsonFile(
    Path.Combine(defaultDataDirectory, "settings.json"),
    optional: true,
    reloadOnChange: false);

builder.Services.AddWindowsService(options => options.ServiceName = ServiceName);

// A Windows service has no console, so the default logger writes nowhere and every sentence in
// this code about what went wrong is discarded. The event log is the one place a technician can
// read them. It is added only when this really is running as a service: a technician running the
// exe in a console keeps the console output, and a machine whose event source cannot be created
// still starts the service rather than failing to run at all.
if (WindowsServiceHelpers.IsWindowsService())
{
    try
    {
        builder.Logging.AddEventLog(eventLog => eventLog.SourceName = EventLogSourceName);
    }
    catch (Exception exception)
    {
        Console.Error.WriteLine($"Could not add the event log: {exception.Message}");
    }
}

var settings = builder.Configuration.GetSection("Connector").Get<ConnectorSettings>()
               ?? new ConnectorSettings { ApiBaseUrl = "https://invalid.example", SiteId = string.Empty };

var problems = settings.Validate();
if (problems.Count > 0)
{
    // Refuse to start rather than run with a configuration that cannot work: a service that
    // starts and silently does nothing is worse than one that says why it will not start.
    foreach (var problem in problems)
    {
        Console.Error.WriteLine($"Connector configuration: {problem}");
    }

    return 2;
}

builder.Services.AddSingleton(settings);
builder.Services.AddSingleton(new TokenStore(settings.ResolvedDataDirectory));
builder.Services.AddSingleton<ISpoolStore>(_ => new FileSpoolStore(Path.Combine(settings.ResolvedDataDirectory, "spool")));
builder.Services.AddSingleton<ISnmpWalkerFactory, SnmpWalkerFactory>();
builder.Services.AddSingleton(sp =>
{
    var tokens = sp.GetRequiredService<TokenStore>();
    return new ConnectorApiClient(new HttpClient { Timeout = TimeSpan.FromSeconds(30) }, settings, _ => Task.FromResult(tokens.Read()));
});
builder.Services.AddSingleton<IConnectorApi>(sp => sp.GetRequiredService<ConnectorApiClient>());
builder.Services.AddSingleton(logBuffer);
builder.Services.AddSingleton<ConnectorRuntime>();
builder.Services.AddSingleton(new CommandKeyStore(settings.ResolvedDataDirectory));
builder.Services.AddSingleton(sp => new ConnectorUpdater(
    new HttpClient { Timeout = TimeSpan.FromMinutes(10) },
    settings,
    sp.GetRequiredService<ILogger<ConnectorUpdater>>()));
builder.Services.AddSingleton<IRouterTargetStore>(_ =>
    new FileRouterTargetStore(Path.Combine(settings.ResolvedDataDirectory, "routers.json")));
builder.Services.AddSingleton<DeviceOrderDispatcher>();
builder.Services.AddSingleton<CommandRunner>();
builder.Services.AddHostedService<ControlPipeServer>();
builder.Services.AddHostedService<ConnectorWorker>();

var host = builder.Build();
await host.RunAsync();
return 0;
