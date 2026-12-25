namespace TechMap.Connector.Core.Config;

/// <summary>
/// The options the enroll command accepts, parsed and checked where it can be tested.
///
/// The point of <c>--api</c> is that a machine can be pointed at its API without anyone editing
/// a file in Program Files: the installer ships a default, and the person at the machine says
/// which server this site belongs to. The value is not a secret, but it is kept out of logs all
/// the same - it is written to the machine's settings file and printed once so the technician
/// can see which server they are about to enrol against, and nowhere else.
/// </summary>
public sealed record EnrollArguments
{
    public const string Usage = "Usage: TechMap.Connector.Service.exe enroll [--api <https://...>] [--data-dir <path>]";

    /// <summary>The API to enrol against, when the caller named one. Null means "use the settings".</summary>
    public string? ApiBaseUrl { get; init; }

    /// <summary>Overrides the data folder; used by tests and by a person debugging an install.</summary>
    public string? DataDirectory { get; init; }

    public static bool TryParse(
        IReadOnlyList<string> arguments,
        out EnrollArguments parsed,
        out string? problem)
    {
        parsed = new EnrollArguments();
        problem = null;

        for (var index = 0; index < arguments.Count; index++)
        {
            var flag = arguments[index];
            switch (flag.ToLowerInvariant())
            {
                case "--api":
                    if (index + 1 >= arguments.Count)
                    {
                        problem = "--api needs an address, for example --api https://api.example.com. " + Usage;
                        return false;
                    }

                    var candidate = arguments[++index].Trim().TrimEnd('/');
                    if (!IsAcceptableApiAddress(candidate, out var reason))
                    {
                        problem = $"--api was refused: {reason} {Usage}";
                        return false;
                    }

                    parsed = parsed with { ApiBaseUrl = candidate };
                    break;

                case "--data-dir":
                    if (index + 1 >= arguments.Count)
                    {
                        problem = "--data-dir needs a path. " + Usage;
                        return false;
                    }

                    parsed = parsed with { DataDirectory = arguments[++index] };
                    break;

                default:
                    // The code is never an argument: argv is in the process list and the shell
                    // history, so an unknown option is refused rather than ignored.
                    problem = $"'{flag}' is not an option this command takes, and the enrollment code is never passed on the command line. {Usage}";
                    return false;
            }
        }

        return true;
    }

    /// <summary>
    /// The same rules the window applies to the same field, in one place: an address typed at a
    /// console and an address typed into the window must be refused for the same reasons, and
    /// the /api one most of all.
    /// </summary>
    private static bool IsAcceptableApiAddress(string value, out string reason) =>
        ApiAddress.TryNormalise(value, out _, out reason);
}
