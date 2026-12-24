using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;
using TechMap.Connector.Core.Discovery;
using TechMap.Connector.Core.Spool;
using TechMap.Connector.Service;

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddWindowsService(options => options.ServiceName = "TechMap Connector");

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
builder.Services.AddSingleton<ISnmpWalkerFactory, PendingSnmpWalkerFactory>();
builder.Services.AddSingleton(sp =>
{
    var tokens = sp.GetRequiredService<TokenStore>();
    return new ConnectorApiClient(new HttpClient { Timeout = TimeSpan.FromSeconds(30) }, settings, _ => Task.FromResult(tokens.Read()));
});
builder.Services.AddSingleton<IConnectorApi>(sp => sp.GetRequiredService<ConnectorApiClient>());
builder.Services.AddHostedService<ConnectorWorker>();

var host = builder.Build();
await host.RunAsync();
return 0;

/// <summary>
/// Placeholder for the SNMP adapter.
///
/// The scaffold deliberately ships no SNMP library: the discovery logic is written against
/// <see cref="ISnmpWalker"/> and tested with a fake, and the adapter that speaks SNMP belongs
/// in its own project with its own review. Until it exists, a run refuses instead of
/// pretending to scan.
/// </summary>
internal sealed class PendingSnmpWalkerFactory : ISnmpWalkerFactory
{
    public ISnmpWalker Create(SnmpCredentials credentials) =>
        throw new NotSupportedException(
            "The SNMP adapter is not part of this scaffold. Add it before running a scan.");
}
