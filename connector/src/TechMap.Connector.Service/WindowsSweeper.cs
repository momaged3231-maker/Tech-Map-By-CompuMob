using System.Diagnostics;
using System.Net.NetworkInformation;
using TechMap.Connector.Core.Discovery;

namespace TechMap.Connector.Service;

/// <summary>
/// The machine's own ICMP echo and its own ARP table.
///
/// The echo goes through <see cref="Ping"/>, which is Windows' ICMP echo under the covers: no
/// elevation, no native package, nothing to install on the machine that runs the agent.
///
/// The ARP table is read from `arp -a` rather than the IP helper API (GetIpNetTable2). Both
/// give the same cache; the API would need the Windows structs marshalled by hand, and a
/// wrong offset there is a crash on a customer's machine that no test here could catch. The
/// command's output is translated on a non-English Windows, so the parser matches an address
/// and a MAC on the same line and never a column heading.
/// </summary>
public sealed class WindowsSweeper : IHostSweeper
{
    private readonly int _timeoutMilliseconds;

    public WindowsSweeper(int timeoutMilliseconds = 1000)
    {
        _timeoutMilliseconds = timeoutMilliseconds;
    }

    public async Task<bool> PingAsync(string address, CancellationToken cancellationToken)
    {
        using var ping = new Ping();

        try
        {
            var reply = await ping.SendPingAsync(address, _timeoutMilliseconds).WaitAsync(cancellationToken);
            return reply.Status == IPStatus.Success;
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception)
        {
            // An address that cannot be probed is an address that did not answer. The sweep
            // counts those separately, so a network that drops everything is not read as empty.
            return false;
        }
    }

    public async Task<IReadOnlyList<ArpEntry>> ReadArpTableAsync(CancellationToken cancellationToken)
    {
        var start = new ProcessStartInfo("arp", "-a")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };

        using var process = Process.Start(start);
        if (process is null)
        {
            return Array.Empty<ArpEntry>();
        }

        try
        {
            var outputTask = process.StandardOutput.ReadToEndAsync(cancellationToken);
            var errorTask = process.StandardError.ReadToEndAsync(cancellationToken);
            await Task.WhenAll(outputTask, errorTask).WaitAsync(cancellationToken);
            await process.WaitForExitAsync(cancellationToken);
            return ArpTableParser.Parse(outputTask.Result);
        }
        catch (OperationCanceledException)
        {
            TryKill(process);
            throw;
        }
    }

    private static void TryKill(Process process)
    {
        try
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
            }
        }
        catch (Exception)
        {
            // Best effort; the sweep must not crash because cleanup failed.
        }
    }
}
