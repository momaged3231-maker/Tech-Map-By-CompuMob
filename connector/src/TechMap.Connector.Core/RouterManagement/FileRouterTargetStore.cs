using System.Text.Json;
using System.Text.Json.Serialization;

namespace TechMap.Connector.Core.RouterManagement;

/// <summary>
/// The routers, read from a JSON file next to the connector's configuration.
///
/// The file is re-read when it changes on disk, so adding a router does not need a service
/// restart. A file that cannot be read is treated as "no routers", never as a crash: a bad
/// edit must not stop the connector from doing its ordinary work.
/// </summary>
public sealed class FileRouterTargetStore : IRouterTargetStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private readonly string _path;
    private readonly object _gate = new();
    private DateTime _loadedAt = DateTime.MinValue;
    private List<RouterTarget> _targets = new();

    public FileRouterTargetStore(string path) => _path = path;

    public RouterTarget? Find(string deviceKey)
    {
        if (string.IsNullOrWhiteSpace(deviceKey)) return null;
        return Load().FirstOrDefault(target =>
            string.Equals(target.DeviceKey, deviceKey, StringComparison.OrdinalIgnoreCase));
    }

    public IReadOnlyList<RouterTarget> All() => Load();

    private IReadOnlyList<RouterTarget> Load()
    {
        lock (_gate)
        {
            DateTime writtenAt;
            try
            {
                writtenAt = File.Exists(_path) ? File.GetLastWriteTimeUtc(_path) : DateTime.MinValue;
            }
            catch (IOException)
            {
                return _targets;
            }

            if (writtenAt == _loadedAt) return _targets;
            _loadedAt = writtenAt;

            if (writtenAt == DateTime.MinValue)
            {
                _targets = new List<RouterTarget>();
                return _targets;
            }

            try
            {
                var text = File.ReadAllText(_path);
                var rows = JsonSerializer.Deserialize<List<RouterTargetFileRow>>(text, Json) ?? new();
                _targets = rows
                    .Where(row => !string.IsNullOrWhiteSpace(row.DeviceKey))
                    .Select(row => new RouterTarget(
                        row.DeviceKey!,
                        row.Address,
                        row.Mac,
                        row.Vendor,
                        row.Model,
                        row.BaseUrl,
                        string.IsNullOrWhiteSpace(row.DriverId) ? "mikrotik-routeros" : row.DriverId!,
                        row.Username,
                        row.Password,
                        row.ApiKey,
                        row.ControllerId,
                        row.SiteId))
                    .ToList();
            }
            catch (Exception error) when (error is IOException or JsonException or UnauthorizedAccessException)
            {
                // A broken file means "no routers", and the reason is kept for the log.
                LastError = error.Message;
                _targets = new List<RouterTarget>();
            }

            return _targets;
        }
    }

    /// <summary>Why the last read failed, if it did. Null when the file read cleanly.</summary>
    public string? LastError { get; private set; }

    private sealed class RouterTargetFileRow
    {
        public string? DeviceKey { get; set; }
        public string? Address { get; set; }
        public string? Mac { get; set; }
        public string? Vendor { get; set; }
        public string? Model { get; set; }
        public string? BaseUrl { get; set; }
        [JsonPropertyName("driverId")]
        public string? DriverId { get; set; }
        public string? Username { get; set; }
        public string? Password { get; set; }
        public string? ApiKey { get; set; }
        public string? ControllerId { get; set; }
        public string? SiteId { get; set; }
    }
}
