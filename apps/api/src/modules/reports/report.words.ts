/**
 * The one place a count becomes a phrase.
 *
 * A client reads "1 addresses" as carelessness, and the report is a document a
 * client keeps. Both renderings (page and PDF) call this, so the summary line cannot
 * read differently in the two.
 */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
