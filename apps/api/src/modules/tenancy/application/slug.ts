/**
 * The address a company is stored under.
 *
 * The tenant table needs a unique slug and the product never shows it, so it is
 * derived rather than asked for: a person types "Mirage Bay Resort" and the row
 * gets `mirage-bay-resort`. Two companies may share a name, so the service retries
 * a taken slug with a numeric suffix; this function only produces the first
 * candidate.
 *
 * A name with no Latin letters (an Arabic company name, for instance) has no slug
 * to derive, so it falls back to `company` and the suffix decides which one it is.
 */
export const SLUG_MAX = 48;
const FALLBACK = 'company';

export function slugFromName(name: string): string {
  const slug = name
    .normalize('NFD')
    // Strip combining marks so "Café" becomes "cafe" rather than "caf-".
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '');
  return slug === '' ? FALLBACK : slug;
}

/**
 * The slugs worth trying for one name, in order.
 *
 * The database still owns uniqueness; this is only the short list of candidates so
 * a collision costs a retry instead of an error the person has to resolve by
 * inventing a second name for their own company.
 */
export function slugCandidates(name: string, attempts = 5): string[] {
  const base = slugFromName(name);
  const candidates = [base];
  for (let n = 2; n <= attempts; n += 1) {
    const suffix = `-${n}`;
    candidates.push(`${base.slice(0, SLUG_MAX - suffix.length)}${suffix}`);
  }
  return candidates;
}
