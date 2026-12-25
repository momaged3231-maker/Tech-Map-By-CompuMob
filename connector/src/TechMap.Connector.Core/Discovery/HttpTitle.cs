using System.Net;
using System.Text.RegularExpressions;

namespace TechMap.Connector.Core.Discovery;

/// <summary>
/// The last thing worth trying on a device that answers nothing else: its own web page title.
///
/// It is a weak signal and is labelled as one. A title is what a device chose to call itself on
/// a page a person can open, which is often the only name a cheap camera or switch will ever
/// give - and it is observed, not guessed, because the device served it.
/// </summary>
public static partial class HttpTitle
{
    /// <summary>The title of the page, or null when the page did not carry one worth keeping.</summary>
    public static string? Extract(string? html)
    {
        if (string.IsNullOrWhiteSpace(html))
        {
            return null;
        }

        var match = TitlePattern().Match(html);
        if (!match.Success)
        {
            return null;
        }

        var title = WebUtility.HtmlDecode(match.Groups[1].Value);
        title = Whitespace().Replace(title, " ").Trim();

        // A blank title, or one that is only a placeholder, names nothing.
        if (title.Length == 0 || title.Length > 120)
        {
            return null;
        }

        foreach (var placeholder in new[] { "untitled document", "document", "index of /", "404 not found" })
        {
            if (title.Equals(placeholder, StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }
        }

        return title;
    }

    [GeneratedRegex("<title[^>]*>(.*?)</title>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex TitlePattern();

    [GeneratedRegex("\\s+")]
    private static partial Regex Whitespace();
}
