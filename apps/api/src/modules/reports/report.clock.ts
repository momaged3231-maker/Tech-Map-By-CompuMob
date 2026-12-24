/**
 * The one clock a report is rendered on.
 *
 * The report is read by people in Cairo, so it says the time they will recognise.
 * The stored timestamp stays UTC ISO; only the rendering is localised, and the zone
 * is printed next to it so nobody has to guess which clock a report is on. Both the
 * printable page and the PDF file read it from here, so they cannot disagree.
 */
const CAIRO_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatReportTime(isoTimestamp: string): string {
  return `${CAIRO_CLOCK.format(new Date(isoTimestamp))} (Africa/Cairo)`;
}
