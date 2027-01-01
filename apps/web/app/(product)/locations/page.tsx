'use client';

import { useEffect, useState } from 'react';
import { LOCATION_KINDS, type LocationKind } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { Pager } from '@/components/pager';
import { SiteTabs } from '@/components/site-tabs';
import {
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  Filters,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
} from '@/components/ui';
import { IconLocations, IconPlus } from '@/components/ui/icons';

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

/**
 * Locations: the inside of one site - a floor, a room, a rack - nested by what contains
 * what.
 *
 * The site is a filter, not a page of its own, and the screen says which site it opened on
 * instead of leaving the reader to infer it from an empty table.
 */
export default function LocationsPage() {
  useBreadcrumbs([{ label: 'Locations' }]);

  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  const sites = useEntityPicker<Site>('/api/v1/sites');
  const [siteId, setSiteId] = useState('');

  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  const [query, setQuery] = useState('');
  const locations = usePagedApi<Location>(
    siteId ? `/api/v1/locations?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );

  const [creating, setCreating] = useState(false);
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

  // A link from the site screen arrives with the site already chosen. Keep the request so the
  // customer picker can follow the site once the site list lands, otherwise the two disagree.
  const [requestedSiteId, setRequestedSiteId] = useState('');
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('siteId');
    if (requested) {
      setSiteId(requested);
      setRequestedSiteId(requested);
    }
  }, []);

  useEffect(() => {
    if (!requestedSiteId) return;
    const site = (sites.data ?? []).find((entry) => entry.id === requestedSiteId);
    if (site?.customerId) setCustomerId(site.customerId);
  }, [sites.data, requestedSiteId]);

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
        body: JSON.stringify({ siteId, name: trimmed, kind, parentId: parentId || null }),
      });
      if (response.status === 201) {
        setName('');
        setCreating(false);
        setMessage(`Added ${trimmed}.`);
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
  const chosenSite = siteOptions.find((site) => site.id === siteId) ?? null;
  const customerName =
    (customers.data ?? []).find((customer) => customer.id === customerId)?.name ?? 'All';

  return (
    <>
      <PageHeader
        title="Locations"
        subtitle="Where inside a site the equipment stands: a floor, a room, a rack."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating((open) => !open)}
            aria-expanded={creating}
            disabled={!siteId}
          >
            <IconPlus size={15} /> New location
          </button>
        }
      />

      {chosenSite ? <SiteTabs siteId={chosenSite.id} active="locations" /> : null}

      {creating ? (
        <Card>
          <CardHead title="Add a location" sub={chosenSite ? `Inside ${chosenSite.name}` : undefined} />
          <CardBody>
            <form onSubmit={onCreate} className="form-grid">
              <Field label="Name" htmlFor="location-name">
                <input
                  id="location-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Server room"
                  autoFocus
                />
              </Field>
              <Field label="Kind" htmlFor="location-kind">
                <select
                  id="location-kind"
                  className="select"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as LocationKind)}
                >
                  {LOCATION_KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Inside" htmlFor="location-parent">
                <select
                  id="location-parent"
                  className="select"
                  value={parentId}
                  onChange={(event) => setParentId(event.target.value)}
                >
                  <option value="">The site itself (top level)</option>
                  {rows.map((row) => (
                    <option key={row.location.id} value={row.location.id}>
                      {'· '.repeat(row.depth)}
                      {row.location.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary">
                  Add location
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setCreating(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <Filters
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search locations" />}
        active={[
          {
            key: 'customer',
            label: 'Customer',
            value: customerName,
            onClear: () => {
              setCustomerId('');
              setSiteId('');
            },
          },
          ...(chosenSite
            ? [
                {
                  key: 'site',
                  label: 'Site',
                  value: chosenSite.name,
                  onClear: () => setSiteId(''),
                },
              ]
            : []),
        ]}
        summary={
          <span className="small muted">
            {locations.busy ? 'Loading…' : `${rows.length} shown`}
          </span>
        }
        panel={
          <>
            <Field label="Customer" htmlFor="customer">
              <EntityPicker
                id="customer"
                label="Customer"
                source={customers}
                value={customerId}
                onChange={(next) => {
                  setCustomerId(next);
                  setSiteId('');
                }}
                emptyLabel="All customers"
              />
            </Field>
            <Field label="Site" htmlFor="site" hint="Locations live inside one site.">
              <EntityPicker
                id="site"
                label="Site"
                source={{ ...sites, data: siteOptions }}
                value={siteId}
                onChange={(next) => {
                              setSiteId(next);
                }}
                emptyLabel="Choose a site"
              />
            </Field>
          </>
        }
      />

      <ResourceAlerts resource={customers} what="customers" />

      <Card>
        <CardHead
          title={chosenSite ? `Locations in ${chosenSite.name}` : 'Locations'}
          sub={chosenSite ? undefined : 'Choose a site to see what is inside it.'}
        />
        <ResourceAlerts resource={locations} what="locations" />

        {locations.busy ? (
          <LoadingState label="Loading locations" rows={2} />
        ) : locations.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconLocations size={18} />}
            title={query.trim() ? 'No locations match this search' : 'Nothing inside this site yet'}
            action={
              query.trim() ? (
                <button type="button" className="btn" onClick={() => setQuery('')}>
                  Clear search
                </button>
              ) : (
                <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                  <IconPlus size={15} /> Add the first location
                </button>
              )
            }
          >
            {query.trim()
              ? 'Try a shorter search, or another site.'
              : 'A location is how an asset gets an address in the report: floor, room, rack.'}
            {!query.trim() && siteOptions.length > 1 ? (
              <p style={{ marginTop: 10 }}>
                <span className="small muted">This customer has other sites: </span>
                {siteOptions
                  .filter((site) => site.id !== siteId)
                  .map((site) => (
                    <button
                      key={site.id}
                      type="button"
                      className="btn btn--sm"
                      style={{ marginInlineStart: 6 }}
                      onClick={() => {
                                          setSiteId(site.id);
                      }}
                    >
                      {site.name}
                    </button>
                  ))}
              </p>
            ) : null}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Location</th>
                    <th scope="col">Kind</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.location.id}>
                      <th scope="row" data-label="Location">
                        <span style={{ paddingInlineStart: row.depth * 18 }}>
                          {row.depth > 0 ? <span className="muted">└ </span> : null}
                          {renaming === row.location.id ? (
                            <form onSubmit={onRename} className="row">
                              <input
                                className="input"
                                aria-label={`Rename ${row.location.name}`}
                                value={renameTo}
                                onChange={(event) => setRenameTo(event.target.value)}
                                maxLength={200}
                                autoFocus
                              />
                              <button type="submit" className="btn btn--sm btn--primary">
                                Save
                              </button>
                              <button
                                type="button"
                                className="btn btn--sm btn--ghost"
                                onClick={() => {
                                  setRenaming(null);
                                  setRenameTo('');
                                }}
                              >
                                Cancel
                              </button>
                            </form>
                          ) : (
                            row.location.name
                          )}
                        </span>
                      </th>
                      <td data-label="Kind">
                        <span className="badge">{row.location.kind}</span>
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => {
                            setRenaming(row.location.id);
                            setRenameTo(row.location.name);
                          }}
                        >
                          Rename
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={locations.page}
                atFirstPage={locations.atFirstPage}
                onNext={locations.next}
                onPrevious={locations.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
