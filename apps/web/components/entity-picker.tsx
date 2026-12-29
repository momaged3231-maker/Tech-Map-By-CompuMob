'use client';

import { useEffect, useState } from 'react';
import { useApi, type ApiResource } from '@/lib/use-api';
import { Combobox } from './ui/combobox';

/** How long typing rests before the picker asks the API, so a name typed quickly costs one request. */
const SEARCH_DEBOUNCE_MS = 250;

export type EntityPickerSource<T> = ApiResource<T[]> & {
  /** The list this source belongs to: a site list for one customer, or null when idle. */
  base: string | null;
  term: string;
  setTerm: (term: string) => void;
};

/**
 * A dropdown that searches instead of loading everything.
 *
 * The pickers used to ask for `limit=100`, which quietly turned a tenant's second
 * hundred customers into customers that do not exist as far as the screen is
 * concerned. This asks for the first page and then narrows it with `?q=` while the
 * person types, so the list is a window on the tenant rather than a truncated copy.
 *
 * `basePath` carries what the screen already filters by (`?customerId=…`); the picker
 * adds its own `q` and `limit`. A null `basePath` keeps it idle, the way `useApi`
 * does, for a site list that waits for a customer.
 *
 * The result spreads the `useApi` resource, so a screen keeps its existing handling of
 * busy, error, MFA and retry without changing a line.
 */
export function useEntityPicker<T>(basePath: string | null, pageSize = 20): EntityPickerSource<T> {
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const [base, setBase] = useState(basePath);

  // A different customer is a different list, and the search belongs to the list it
  // was typed for: reset it here, during the render that sees the new list, so a term
  // from the old one can never filter the new one, not even for a debounce interval.
  if (base !== basePath) {
    setBase(basePath);
    setTerm('');
    setQuery('');
  }

  useEffect(() => {
    const timer = setTimeout(() => setQuery(term.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term]);

  const separator = basePath && basePath.includes('?') ? '&' : '?';
  const path =
    basePath === null
      ? null
      : `${basePath}${separator}limit=${pageSize}${query ? `&q=${encodeURIComponent(query)}` : ''}`;

  const resource = useApi<T[]>(path);
  return { ...resource, base: basePath, term, setTerm };
}

/**
 * The search box and the dropdown it narrows, as one control.
 *
 * The select keeps the id the screen's `<label htmlFor>` already points at. When the
 * search hides the current selection, the option stays in the list under its
 * remembered name, so a filter never looks like "nothing selected". A new list forgets
 * that name, because it belonged to the old one.
 */
export function EntityPicker<T extends { id: string }>({
  id,
  label,
  source,
  value,
  onChange,
  nameOf,
  emptyLabel,
  onCreate,
}: {
  id: string;
  label: string;
  source: EntityPickerSource<T>;
  value: string;
  onChange: (id: string) => void;
  nameOf?: ((item: T) => string) | undefined;
  emptyLabel?: string | undefined;
  /**
   * Adds a name the list does not have yet, from inside the picker. The picker is a
   * window on the tenant's own list, so a missing name is a name to add here rather
   * than a reason to leave the form and come back. Returning the created row lets the
   * picker show its name immediately, before the reloaded list comes back.
   */
  onCreate?: ((term: string) => Promise<{ id: string; label: string } | null>) | undefined;
}) {
  const rows = source.data ?? [];
  const name = nameOf ?? ((item: T) => (item as { name?: string }).name ?? item.id);
  // A selection the current search hides still shows its name: the search belongs to
  // the list, not to the choice already made.
  const [remembered, setRemembered] = useState<{ id: string; label: string } | null>(null);

  const shown = rows.find((row) => row.id === value) ?? null;

  return (
    <Combobox
      id={id}
      label={label}
      value={value}
      onChange={(next) => {
        const row = rows.find((item) => item.id === next);
        if (row) setRemembered({ id: next, label: name(row) });
        onChange(next);
      }}
      options={rows.map((row) => ({ id: row.id, label: name(row) }))}
      placeholder={emptyLabel ?? `Choose a ${label.toLowerCase()}`}
      allLabel={emptyLabel}
      selectedLabel={shown ? name(shown) : remembered?.id === value ? remembered.label : undefined}
      term={source.term}
      onTerm={source.setTerm}
      loading={source.busy}
      searchPlaceholder={`Search ${label.toLowerCase()}s`}
      emptyText={`No ${label.toLowerCase()} matches that search.`}
      onCreate={
        onCreate
          ? async (term) => {
              const created = await onCreate(term);
              if (!created) return;
              setRemembered(created);
              onChange(created.id);
            }
          : undefined
      }
    />
  );
}
