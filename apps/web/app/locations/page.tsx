'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LOCATION_KINDS, type LocationKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';
import { DefaultFilterNote } from '../../components/screen-state';

interface Customer {
  id: string;
  name: string;
}

interface Site {
  id: string;
  customerId: string;
  name: string;
}

interface Location {
  id: string;
  siteId: string;
  parentId: string | null;
  kind: LocationKind;
  name: string;
}

interface TreeRow {
  location: Location;
  depth: number;
}

/** Flat list to indented rows, so a hierarchy is readable without a tree widget. */
function toRows(locations: Location[]): TreeRow[] {
  const byParent = new Map<string | null, Location[]>();
  for (const location of locations) {
    const siblings = byParent.get(location.parentId) ?? [];
    siblings.push(location);
    byParent.set(location.parentId, siblings);
  }
  const rows: TreeRow[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const location of byParent.get(parentId) ?? []) {
      rows.push({ location, depth });
      walk(location.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

export default function LocationsPage() {
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  // Every site the caller can see, asked for at the same time as the customer list rather
  // than after it. The customer filter is applied here, so the screen still behaves as one
  // that fetched its sites per customer - it just does not wait two round trips to do it.
  const sites = useEntityPicker<Site>('/api/v1/sites');
  const [siteId, setSiteId] = useState('');

  // The site list is unfiltered by the API (one request, in parallel with the customer list);
  // the customer still narrows it here, so a screen shows the same sites it always did.
  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  // Whether a person picked the site, as opposed to the screen opening on the first one.
  const [siteChosen, setSiteChosen] = useState(false);
  const [query, setQuery] = useState('');
  const locations = usePagedApi<Location>(
    siteId ? `/api/v1/locations?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );

  const [name, setName] = useState('');
  const [kind, setKind] = useState<LocationKind>('area');
  const [parentId, setParentId] = useState('');
  const [message, setMessage] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameTo, setRenameTo] = useState('');

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  // A link from the sites screen arrives with the site already chosen.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('siteId');
    if (requested) setSiteId(requested);
  }, []);

  useEffect(() => {
    const first = siteOptions[0];
    if (!siteId && first) setSiteId(first.id);
  }, [siteOptions, siteId]);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !siteId) return;
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/locations', {
        method: 'POST',
        body: JSON.stringify({
          siteId,
          name: trimmed,
          kind,
          parentId: parentId || null,
        }),
      });
      if (response.status === 201) {
        setName('');
        locations.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot create locations.'
          : (problem.message ?? 'Could not create the location.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  async function onRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = renameTo.trim();
    if (!trimmed || !renaming) return;
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/locations/${renaming}`, {
        method: 'PUT',
        body: JSON.stringify({ name: trimmed }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot change locations.'
            : (problem.message ?? 'Could not rename the location.'),
        );
        return;
      }
      setRenaming(null);
      setRenameTo('');
      locations.reload();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const rows = toRows(locations.data ?? []);
  const failure = customers.error || sites.error || locations.error;
  const defaultSite = siteOptions.find((site) => site.id === siteId)?.name;
  const canRetry = customers.canRetry || sites.canRetry || locations.canRetry;

  return (
    <main>
      <h1>Locations</h1>

      {customers.needsMfa || sites.needsMfa || locations.needsMfa ? (
        <p role="alert">
          Your role needs two-factor authentication before it can change anything. <Link href="/mfa">Set up or verify</Link>.
        </p>
      ) : null}

      {customers.needsSignIn || sites.needsSignIn || locations.needsSignIn ? (
        <p role="alert">
          You are signed out. <Link href="/signin">Sign in</Link>.
        </p>
      ) : null}

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          {canRetry ? (
            <button
              type="button"
              onClick={() => {
                customers.reload();
                sites.reload();
                locations.reload();
              }}
            >
              Try again
            </button>
          ) : null}
        </p>
      ) : null}

      {message ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {message}
        </p>
      ) : null}

      <p>
        <label htmlFor="customer">Customer</label>{' '}
        <EntityPicker
          id="customer"
          label="Customer"
          source={customers}
          value={customerId}
          onChange={(next) => {
            setCustomerId(next);
            setSiteId('');
          }}
        />{' '}
        <label htmlFor="site">Site</label>{' '}
        <EntityPicker
          id="site"
          label="Site"
          source={{ ...sites, data: siteOptions }}
          value={siteId}
          onChange={(next) => {
            setSiteChosen(true);
            setSiteId(next);
          }}
        />
      </p>

      {!siteChosen && defaultSite ? (
        <DefaultFilterNote what="locations" filter="site" value={defaultSite} />
      ) : null}

      <form onSubmit={onCreate}>
        <label htmlFor="name">New location</label>{' '}
        <input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />{' '}
        <label htmlFor="kind">Kind</label>{' '}
        <select id="kind" value={kind} onChange={(event) => setKind(event.target.value as LocationKind)}>
          {LOCATION_KINDS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>{' '}
        <label htmlFor="parent">Inside</label>{' '}
        <select id="parent" value={parentId} onChange={(event) => setParentId(event.target.value)}>
          <option value="">Site (top level)</option>
          {rows.map((row) => (
            <option key={row.location.id} value={row.location.id}>
              {'· '.repeat(row.depth)}{row.location.name}
            </option>
          ))}
        </select>{' '}
        <button type="submit">Add</button>
      </form>

      {locations.busy ? (
        <p>Loading…</p>
      ) : rows.length === 0 ? (
        <p>No locations in this site yet.</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.location.id} style={{ marginLeft: `${row.depth * 16}px` }}>
              {renaming === row.location.id ? (
                <form onSubmit={onRename}>
                  <input
                    aria-label={`Rename ${row.location.name}`}
                    value={renameTo}
                    onChange={(event) => setRenameTo(event.target.value)}
                    maxLength={200}
                  />{' '}
                  <button type="submit">Save</button>{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setRenaming(null);
                      setRenameTo('');
                    }}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  {row.location.name} <small>({row.location.kind})</small>{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setRenaming(row.location.id);
                      setRenameTo(row.location.name);
                    }}
                  >
                    Rename
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <p>
        <Link href="/customers">Customers</Link> · <Link href="/projects">Projects</Link> · <Link href="/sites">Sites</Link> · <Link href="/assets">Assets</Link>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={locations.page} atFirstPage={locations.atFirstPage} onNext={locations.next} onPrevious={locations.previous} />
    </main>
  );
}
