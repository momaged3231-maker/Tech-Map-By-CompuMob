using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using TechMap.Connector.Core.Api;
using TechMap.Connector.Core.Config;

namespace TechMap.Connector.Service;

/// <summary>What happened when an update was attempted, in the terms the panel shows.</summary>
public sealed record UpdateOutcome(bool Started, string? Code, string Message);

/// <summary>
/// Installing a new build without anyone driving to the site.
///
/// The order carries the link and the checksum, and both were signed by the server, so the file
/// this downloads is the file that was published. The checksum is checked before anything runs:
/// a download that does not match is deleted and reported, never handed to the installer.
///
/// The install itself has to happen outside this process, because the installer replaces this
/// process's own executable. A short script is written beside the download and started detached:
/// it waits a moment, runs msiexec quietly, then starts the service again. The agent reports the
/// new version in its next heartbeat, which is how the panel knows it worked.
/// </summary>
public sealed class ConnectorUpdater
{
    private static readonly Regex VersionPattern = new(@"^\d+\.\d+\.\d+$", RegexOptions.Compiled);
    private static readonly Regex ChecksumPattern = new("^[0-9a-f]{64}$", RegexOptions.Compiled);

    private readonly HttpClient _http;
    private readonly ConnectorSettings _settings;
    private readonly ILogger<ConnectorUpdater> _log;

    public ConnectorUpdater(HttpClient http, ConnectorSettings settings, ILogger<ConnectorUpdater> log)
    {
        _http = http;
        _settings = settings;
        _log = log;
    }

    public async Task<UpdateOutcome> InstallAsync(UpdateInstruction instruction, CancellationToken cancellationToken)
    {
        if (!OperatingSystem.IsWindows())
        {
            return new UpdateOutcome(false, "UPDATE_NOT_WINDOWS", "This build only updates on Windows.");
        }

        if (!VersionPattern.IsMatch(instruction.Version))
        {
            return new UpdateOutcome(false, "UPDATE_VERSION", $"'{instruction.Version}' is not a version number.");
        }

        if (!Uri.TryCreate(instruction.Url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
        {
            return new UpdateOutcome(false, "UPDATE_URL", "An update is downloaded over https only.");
        }

        var checksum = instruction.Sha256.ToLowerInvariant();
        if (!ChecksumPattern.IsMatch(checksum))
        {
            return new UpdateOutcome(false, "UPDATE_CHECKSUM", "The order carries no usable SHA-256 for the build.");
        }

        var folder = Path.Combine(_settings.ResolvedDataDirectory, "update");
        Directory.CreateDirectory(folder);
        var installer = Path.Combine(folder, $"TechMap.Connector.{instruction.Version}.msi");

        try
        {
            using var response = await _http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return new UpdateOutcome(
                    false,
                    "UPDATE_DOWNLOAD",
                    $"The build download answered {(int)response.StatusCode} {response.ReasonPhrase}.");
            }

            await using var file = File.Create(installer);
            await response.Content.CopyToAsync(file, cancellationToken);
        }
        catch (Exception exception) when (exception is HttpRequestException or IOException or TaskCanceledException)
        {
            return new UpdateOutcome(false, "UPDATE_DOWNLOAD", $"The build could not be downloaded: {exception.Message}");
        }

        var actual = await Sha256Async(installer, cancellationToken);
        if (!string.Equals(actual, checksum, StringComparison.Ordinal))
        {
            TryDelete(installer);
            return new UpdateOutcome(
                false,
                "UPDATE_CHECKSUM_MISMATCH",
                $"The downloaded build hashes to {actual}, not {checksum}. It was deleted and not run.");
        }

        return Launch(installer, instruction.Version, folder);
    }

    private UpdateOutcome Launch(string installer, string version, string folder)
    {
        // A script rather than a chain of Process.Start calls: the installer has to stop this
        // service, which stops this process, so everything after that point must already belong
        // to something else. `ping` is the sleep: `timeout` refuses to run without a console.
        var script = Path.Combine(folder, "install.cmd");
        var lines = new[]
        {
            "@echo off",
            "ping -n 4 127.0.0.1 >nul",
            $"msiexec /i \"{installer}\" /qn /norestart",
            "sc start TechMapConnector >nul 2>&1",
        };
        File.WriteAllLines(script, lines);

        try
        {
            var start = new ProcessStartInfo("cmd.exe", $"/c \"{script}\"")
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden,
                WorkingDirectory = folder,
            };
            Process.Start(start);
        }
        catch (Exception exception)
        {
            _log.LogWarning("Could not start the installer for {Version}: {Message}", version, exception.Message);
            return new UpdateOutcome(false, "UPDATE_LAUNCH", $"The installer could not be started: {exception.Message}");
        }

        return new UpdateOutcome(
            true,
            null,
            $"Installing {version} now. The service stops, the build is replaced and it starts again; the new version appears here after its next check-in.");
    }

    private static async Task<string> Sha256Async(string path, CancellationToken cancellationToken)
    {
        await using var stream = File.OpenRead(path);
        var hash = await SHA256.HashDataAsync(stream, cancellationToken);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // The file stays behind; it is a file nobody will run.
        }
    }
}
