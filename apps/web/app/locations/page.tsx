'use client';

import { useEffect, useState } from 'react';
import { LOCATION_KINDS, type LocationKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, useApi, usePagedApi } from '../../lib/use-api';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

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
  const customers = useApi<Customer[]>('/api/v1/customers?limit=100');
  const [customerId, setCustomerId] = useState('');
  const sites = useApi<Site[]>(customerId ? `/api/v1/sites?customerId=${customerId}&limit=100` : null);
  const [siteId, setSiteId] = useState('');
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
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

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
  const canRetry = customers.canRetry || sites.canRetry || locations.canRetry;

  return (
    <main>
      <h1>Locations</h1>

      {customers.needsMfa || sites.needsMfa || locations.needsMfa ? (
        <p role="alert">
          Your role needs two-factor authentication before it can change anything. <a href="/mfa">Set up or verify</a>.
        </p>
      ) : null}

      {customers.needsSignIn || sites.needsSignIn || locations.needsSignIn ? (
        <p role="alert">
          You are signed out. <a href="/signin">Sign in</a>.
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
        <select
          id="customer"
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.target.value);
            setSiteId('');
          }}
        >
          {(customers.data ?? []).map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>{' '}
        <label htmlFor="site">Site</label>{' '}
        <select id="site" value={siteId} onChange={(event) => setSiteId(event.target.value)}>
          {(sites.data ?? []).map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </p>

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
        <a href="/customers">Customers</a> · <a href="/projects">Projects</a> · <a href="/sites">Sites</a> · <a href="/assets">Assets</a>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={locations.page} atFirstPage={locations.atFirstPage} onNext={locations.next} onPrevious={locations.previous} />
    </main>
  );
}
