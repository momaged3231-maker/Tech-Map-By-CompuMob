namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// Reading a page or a description document.
///
/// It is deliberately narrow: http and https only, a short timeout, and a size ceiling, because
/// this is pointed at devices a technician did not configure and some of them answer with
/// something enormous. A failure is null, never an exception the scan has to survive.
/// </summary>
public sealed class HttpReader : IHttpReader
{
    private const int MaxBytes = 512 * 1024;

    private readonly HttpClient _client;

    public HttpReader(HttpClient? client = null)
    {
        _client = client ?? new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
    }

    public async Task<string?> GetAsync(string url, CancellationToken cancellationToken)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return null;
        }

        try
        {
            using var response = await _client.GetAsync(uri, HttpCompletionOption.ResponseContentRead, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            if (response.Content.Headers.ContentLength is { } length && length > MaxBytes)
            {
                return null;
            }

            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            return body.Length > MaxBytes ? null : body;
        }
        catch (HttpRequestException)
        {
            return null;
        }
        catch (TaskCanceledException)
        {
            return null;
        }
    }
}
