using TechMap.Connector.Core.Discovery;
using Xunit;

namespace TechMap.Connector.Core.Tests;

public sealed class PrinterStatusTests
{
    [Fact]
    public void An_idle_printer_with_nothing_wrong_is_ready()
    {
        var status = PrinterStatusDecoder.Decode(3, new byte[] { 0x00 });

        Assert.True(status.IsReady);
        Assert.True(status.IsKnown);
        Assert.Equal("Ready", status.Sentence);
    }

    [Fact]
    public void A_printer_that_is_printing_says_so_rather_than_ready()
    {
        var status = PrinterStatusDecoder.Decode(4, null);

        Assert.False(status.IsReady);
        Assert.Equal("Printing", status.Sentence);
    }

    [Fact]
    public void A_printer_with_no_paper_says_that_even_though_it_is_idle()
    {
        // Idle, and the noPaper bit is set: the bit is the fact a technician needs.
        var status = PrinterStatusDecoder.Decode(3, new byte[] { 0x40 });

        Assert.False(status.IsReady);
        Assert.Equal("No paper", status.Sentence);
        Assert.Contains("No paper", status.Conditions);
    }

    [Fact]
    public void Conditions_are_listed_the_way_a_person_would_say_them()
    {
        // noPaper and doorOpen together: 0x40 | 0x08.
        var status = PrinterStatusDecoder.Decode(3, new byte[] { 0x48 });

        Assert.Equal("No paper, Cover open", status.Sentence);
        Assert.Equal(2, status.Conditions.Count);
    }

    [Fact]
    public void An_offline_printer_is_not_called_ready()
    {
        var status = PrinterStatusDecoder.Decode(3, new byte[] { 0x02 });

        Assert.False(status.IsReady);
        Assert.Equal("Offline", status.Sentence);
    }

    [Fact]
    public void A_printer_that_reports_nothing_stays_unknown_rather_than_ready()
    {
        var status = PrinterStatusDecoder.Decode(null, null);

        Assert.False(status.IsKnown);
        Assert.False(status.IsReady);
        Assert.Equal("The printer did not report a status", status.Sentence);
    }

    [Fact]
    public void The_two_values_the_standard_calls_unknown_are_unknown()
    {
        Assert.False(PrinterStatusDecoder.Decode(1, null).IsKnown);
        Assert.False(PrinterStatusDecoder.Decode(2, null).IsKnown);
    }

    [Fact]
    public void A_second_byte_that_was_not_reported_adds_no_conditions()
    {
        var status = PrinterStatusDecoder.Decode(3, new byte[] { 0x00 });

        Assert.Empty(status.Conditions);
    }

    [Fact]
    public void The_second_byte_carries_the_tray_conditions()
    {
        // inputTrayEmpty 0x04 in the second byte.
        var status = PrinterStatusDecoder.Decode(3, new byte[] { 0x00, 0x04 });

        Assert.Equal("Input tray empty", status.Sentence);
    }
}
