import type { AssetCategory } from '@techmap/contracts';

/**
 * How a category is written on screen. "Access point", not "access_point": the
 * stored value is a token, the label is a sentence a person reads.
 */
const LABELS: Record<AssetCategory, string> = {
  camera: 'Camera',
  nvr: 'NVR',
  switch: 'Switch',
  router: 'Router',
  access_point: 'Access point',
  firewall: 'Firewall',
  other: 'Other',
};

export function categoryLabel(category: AssetCategory): string {
  return LABELS[category] ?? 'Other';
}

/**
 * The value of one recorded field, ready to print. A field nobody filled in reads
 * "Not recorded" rather than a dash, because on an as-built a missing fact is worth
 * knowing, not hiding.
 */
export function specText(value: string | number | undefined, unit?: string): string {
  if (value === undefined || value === null || value === '') return 'Not recorded';
  return unit ? `${value} ${unit}` : String(value);
}
