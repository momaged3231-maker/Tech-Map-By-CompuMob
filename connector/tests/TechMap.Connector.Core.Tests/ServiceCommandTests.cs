using TechMap.Connector.Core.Control;
using Xunit;

namespace TechMap.Connector.Core.Tests;

/// <summary>
/// The argument the window hands to its elevated copy, and the sentence a failure produces.
///
/// This is the part of Start/Stop that can be wrong in a way nobody notices until a technician
/// is standing at a machine: the switch parsed the wrong way starts nothing, and a refusal that
/// says nothing useful leaves them clicking again. Neither needs Windows to test.
/// </summary>
public sealed class ServiceCommandTests
{
    [Fact]
    public void ReadsTheSwitchItWrites()
    {
        foreach (var command in new[] { ServiceCommand.Start, ServiceCommand.Stop })
        {
            var arguments = ServiceCommands.ArgumentFor(command).Split(' ');

            Assert.Equal(command, ServiceCommands.Parse(arguments));
        }
    }

    [Fact]
    public void AnOrdinaryLaunchAsksForNothing()
    {
        Assert.Null(ServiceCommands.Parse([]));
        Assert.Null(ServiceCommands.Parse(null));
        Assert.Null(ServiceCommands.Parse(["--verbose"]));
    }

    [Fact]
    public void TheSwitchWithoutAWordAfterItAsksForNothing()
    {
        Assert.Null(ServiceCommands.Parse(["--service"]));
    }

    [Fact]
    public void AnUnknownWordAfterTheSwitchAsksForNothing()
    {
        // Better to open the window than to guess at a service change nobody asked for.
        Assert.Null(ServiceCommands.Parse(["--service", "restart"]));
    }

    [Fact]
    public void TheSwitchIsReadWhateverCaseItArrivesIn()
    {
        Assert.Equal(ServiceCommand.Stop, ServiceCommands.Parse(["--SERVICE", "STOP"]));
    }

    [Fact]
    public void TheSwitchIsFoundAmongOtherArguments()
    {
        Assert.Equal(ServiceCommand.Start, ServiceCommands.Parse(["--quiet", "--service", "start", "--wait"]));
    }

    [Fact]
    public void EveryOutcomeSaysWhatHappened()
    {
        Assert.Contains("starting", ServiceCommands.Done(ServiceCommand.Start), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("stopping", ServiceCommands.Done(ServiceCommand.Stop), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("nothing changed", ServiceCommands.Declined, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("not installed", ServiceCommands.NotInstalled, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("already running", ServiceCommands.AlreadyInState(ServiceCommand.Start), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("already stopped", ServiceCommands.AlreadyInState(ServiceCommand.Stop), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ARefusalRepeatsWhatWindowsSaid()
    {
        var sentence = ServiceCommands.Refused(ServiceCommand.Start, "Access is denied.");

        Assert.Contains("start", sentence, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Access is denied.", sentence, StringComparison.Ordinal);
    }
}
