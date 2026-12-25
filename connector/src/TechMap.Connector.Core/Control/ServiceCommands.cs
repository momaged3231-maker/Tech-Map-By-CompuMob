namespace TechMap.Connector.Core.Control;

/// <summary>The two things the window may ask Windows to do to the service.</summary>
public enum ServiceCommand
{
    Start,
    Stop,
}

/// <summary>
/// Starting and stopping the service from the window.
///
/// The window itself runs unelevated on purpose: it reads two files and asks the service for a
/// scan, and neither needs administrator rights. Changing a service does, so the window
/// relaunches itself once with a single argument, Windows asks the person for permission, and
/// that short-lived copy does the one thing and exits. No administrator window stays open, and
/// the thing that runs elevated is a fixed sentence rather than whatever the person clicks.
///
/// The words are here rather than in the window so the sentence a failure produces can be
/// tested without a service, a UAC prompt or Windows at all.
/// </summary>
public static class ServiceCommands
{
    public const string ServiceName = "TechMapConnector";

    /// <summary>The switch the window passes to its elevated copy.</summary>
    public const string Switch = "--service";

    public static string Verb(ServiceCommand command) =>
        command == ServiceCommand.Start ? "start" : "stop";

    /// <summary>The whole argument string the elevated copy is started with.</summary>
    public static string ArgumentFor(ServiceCommand command) => $"{Switch} {Verb(command)}";

    /// <summary>
    /// The command in a launch's arguments, or null for an ordinary launch. A copy started by
    /// the button carries the switch; a copy started by a double-click carries nothing.
    /// </summary>
    public static ServiceCommand? Parse(string[]? args)
    {
        if (args is null)
        {
            return null;
        }

        for (var index = 0; index < args.Length - 1; index++)
        {
            if (!string.Equals(args[index], Switch, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var verb = args[index + 1];

            if (string.Equals(verb, "start", StringComparison.OrdinalIgnoreCase))
            {
                return ServiceCommand.Start;
            }

            if (string.Equals(verb, "stop", StringComparison.OrdinalIgnoreCase))
            {
                return ServiceCommand.Stop;
            }
        }

        return null;
    }

    /// <summary>What the person reads after Windows accepted the change.</summary>
    public static string Done(ServiceCommand command) => command == ServiceCommand.Start
        ? "Windows is starting the service. Its first line appears in the log below within a few seconds."
        : "Windows is stopping the service. Its state in the rail changes when it has finished.";

    /// <summary>Windows asked for permission and the person said no. Nothing was attempted.</summary>
    public static string Declined =>
        "Windows asked whether this account may change the service and the answer was no, so nothing changed. " +
        "The rail still shows the state the service is really in.";

    /// <summary>Windows refused for a reason of its own, and the reason is the sentence.</summary>
    public static string Refused(ServiceCommand command, string reason) =>
        $"Windows would not {Verb(command)} the service: {reason}";

    /// <summary>Nothing to do, so nothing was done, and the rail already says why.</summary>
    public static string AlreadyInState(ServiceCommand command) => command == ServiceCommand.Start
        ? "The service is already running."
        : "The service is already stopped.";

    /// <summary>The service is not installed on this machine, so there is nothing to start.</summary>
    public static string NotInstalled =>
        "The TechMap Connector service is not installed on this machine, so there is nothing to start or stop. " +
        "Install the connector from the MSI, then open this window again.";
}
