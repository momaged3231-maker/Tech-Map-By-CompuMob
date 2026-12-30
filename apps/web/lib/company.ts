/**
 * What a person types when they create their own company.
 *
 * Free of framework imports so `tests/web/company.test.mjs` can exercise it without
 * booting Next. The API validates the same thing again and the database function
 * validates it a third time; this copy exists so the form can say what is wrong
 * before a round trip, not so it can be the only check.
 */

export const COMPANY_NAME_MAX = 120;

/** Null when the name is usable, otherwise the sentence the field shows. */
export function companyNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Type your company name.';
  if (trimmed.length > COMPANY_NAME_MAX) return `Keep it to ${COMPANY_NAME_MAX} characters or fewer.`;
  return null;
}
