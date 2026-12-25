using System.IO.Pipes;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using TechMap.Connector.Core.Control;

namespace TechMap.Connector.Service;

/// <summary>
/// The service's end of the control pipe.
///
/// It accepts one connection at a time, reads one line, answers one line, and closes. The only
/// verb is SCAN; everything else is answered UNKNOWN and does nothing. That is the whole
/// security model: the pipe cannot be used to read the token, change the API address or stop
/// the service, so it does not matter that the window connecting to it is unelevated.
///
/// A pipe rather than a file the worker watches, because the window and the service are in
/// different sessions: a window opened by a logged-in technician talks to a service running in
/// session 0, and a named pipe is the supported way to do that without a message loop.
/// </summary>
public sealed class ControlPipeServer : BackgroundService
{
    private readonly ConnectorRuntime _runtime;
    private readonly ILogger<ControlPipeServer> _log;

    public ControlPipeServer(ConnectorRuntime runtime, ILogger<ControlPipeServer> log)
    {
        _runtime = runtime;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var server = new NamedPipeServerStream(
                    ControlPipe.Name,
                    PipeDirection.InOut,
                    maxNumberOfServerInstances: 4,
                    PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous);

                await server.WaitForConnectionAsync(stoppingToken);

                using var reader = new StreamReader(server);
                using var writer = new StreamWriter(server) { AutoFlush = true };

                var line = await reader.ReadLineAsync(stoppingToken);
                var reply = ControlPipe.UnknownReply;

                if (ControlPipe.IsScanRequest(line))
                {
                    if (_runtime.IsScanning)
                    {
                        reply = ControlPipe.BusyReply;
                    }
                    else
                    {
                        _runtime.RequestScan();
                        reply = ControlPipe.AcceptedReply;
                        _log.LogInformation("A scan was requested from the connector window.");
                    }
                }

                await writer.WriteLineAsync(reply.AsMemory(), stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch (Exception exception)
            {
                // The pipe is a convenience, not the agent's job. A client that disconnects
                // mid-line, or a pipe that cannot be created, must not stop the service.
                _log.LogWarning("The control pipe failed: {Message}", exception.Message);
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
        }
    }
}
