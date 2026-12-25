import { UnprocessableEntityException } from '@nestjs/common';
import { ASSET_SPEC_FIELDS, type AssetCategory, type AssetSpecs } from '@techmap/contracts';

function rejected(message: string): UnprocessableEntityException {
  return new UnprocessableEntityException({ message, code: 'ASSET_SPEC_INVALID' });
}

/**
 * The per-category fields, validated against the same definitions the screen reads.
 *
 * The definitions live in the contracts package so the web form and this check can
 * never disagree about what a camera has. A field the category does not list is
 * refused rather than stored: an asset carrying a `channel_count` because it used to
 * be an NVR would be a quiet lie in the database.
 *
 * An empty value is dropped, not stored as an empty string: "not recorded" is a
 * state the screens have to show, and "" is not it.
 */
export function validateSpecs(category: AssetCategory, input: unknown): AssetSpecs {
  const fields = ASSET_SPEC_FIELDS[category] ?? [];
  const known = new Map(fields.map((field) => [field.key, field]));
  const raw = input ?? {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw rejected('The details must be an object of field names and values');
  }

  const specs: AssetSpecs = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const field = known.get(key);
    if (!field) throw rejected(`A ${category.replace('_', ' ')} has no field called ${key}`);
    if (value === null || value === undefined || value === '') continue;

    if (field.kind === 'number') {
      const numeric = typeof value === 'number' ? value : Number(String(value).trim());
      if (!Number.isFinite(numeric) || numeric < 0) throw rejected(`${field.label} must be a number`);
      specs[key] = numeric;
      continue;
    }
    if (field.kind === 'enum') {
      const text = String(value);
      if (!(field.options ?? []).includes(text)) {
        throw rejected(`${field.label} must be one of: ${(field.options ?? []).join(', ')}`);
      }
      specs[key] = text;
      continue;
    }
    if (field.kind === 'date') {
      const text = String(value).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) {
        throw rejected(`${field.label} must be a date, as YYYY-MM-DD`);
      }
      specs[key] = text;
      continue;
    }
    const text = String(value).trim();
    // A field of spaces is a field nobody filled in, not a value of two spaces.
    if (text === '') continue;
    if (text.length > 200) throw rejected(`${field.label} is too long`);
    specs[key] = text;
  }
  return specs;
}

/** The channel count an NVR declares, or null when nobody has recorded one yet. */
export function channelCountOf(specs: AssetSpecs): number | null {
  const value = specs['channel_count'];
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.floor(value);
  return null;
}
