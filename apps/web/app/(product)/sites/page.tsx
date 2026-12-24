'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { ArchiveButton } from '@/components/archive-button';
import { Pager } from '@/components/pager';
import { RowMenu } from '@/components/ui/menu';
import {
  Badge,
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
  Segmented,
} from '@/components/ui';
import { IconPlus, IconSites } from '@/components/ui/icons';

interface Customer {
  id: string;
  name: string;
}

interface Site {
  id: string;
  customerId: string;
  name: string;
  createdAt: string;
  archivedAt: string | null;
}

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * Sites: one building or plant room per row, under the customer that owns it.
 *
 * The customer picker opens on the first customer so the screen has something to show, and
 * says which one it picked, because an empty list that quietly belongs to a customer you did
 * not choose reads as an empty product. A link from a customer's own screen arrives with
 * that customer already selected.
 */
export default function SitesPage() {
  useBreadcrumbs([{ label: 'Sites' }]);

  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'all'>('active');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameTo, setRenameTo] = useState('');

  const includeArchived = view === 'all';
  const sites = usePagedApi<Site>(
    customerId
      ? `/api/v1/sites?customerId=${customerId}&q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}`
      : null,
  );

  // A link from a customer screen arrives with the customer already chosen.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('customerId');
    if (requested) setCustomerId(requested);
  }, []);

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !customerId) return;
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/customers/${customerId}/sites`, {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      if (response.status === 201) {
        setName('');
        setCreating(false);
        setMessage(`Added ${trimmed}.`);
        sites.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot create sites.'
          : (problem.message ?? 'Could not create the site.'),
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
      const response = await apiFetch(`/api/v1/sites/${renaming}`, {
        method: 'PUT',
        body: JSON.stringify({ name: trimmed }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot change sites.'
            : (problem.message ?? 'Could not rename the site.'),
        );
        return;
      }
      setRenaming(null);
      setRenameTo('');
      sites.reload();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const rows = sites.data ?? [];
  const chosen = (customers.data ?? []).find((customer) => customer.id === customerId) ?? null;

  return (
    <>
      <PageHeader
        title="Sites"
        subtitle="A site is one building or one plant room. Assets, diagrams and site reports belong to a site."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating((open) => !open)}
            aria-expanded={creating}
            disabled={!customerId}
          >
            <IconPlus size={15} /> New site
          </button>
        }
      />

      {creating ? (
        <Card>
          <CardHead title="Add a site" sub={chosen ? `Under ${chosen.name}` : 'Choose a customer first'} />
          <CardBody>
            <form onSubmit={onCreate} className="form-grid">
              <Field label="Site name" htmlFor="site-name" hint="A building, a floor or a plant room.">
                <input
                  id="site-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Beach Annex"
                  autoFocus
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary">
                  Add site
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
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search sites" />}
        active={[
          {
            key: 'customer',
            label: 'Customer',
            value: chosen?.name ?? 'All',
            onClear: () => setCustomerId(''),
          },
          ...(includeArchived
            ? [{ key: 'view', label: 'Status', value: 'All', onClear: () => setView('active') }]
            : []),
        ]}
        summary={
          <span className="small muted">{sites.busy ? 'Loading…' : `${rows.length} shown`}</span>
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
                  setRenaming(null);
                }}
                emptyLabel="All customers"
              />
            </Field>
            <Field label="Status" htmlFor="sites-view">
              <Segmented
                label="Which sites"
                value={view}
                onChange={setView}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'all', label: 'With archived' },
                ]}
              />
            </Field>
          </>
        }
      />

      <ResourceAlerts resource={customers} what="customers" />

      <Card>
        <CardHead
          title="Sites"
        />
        <ResourceAlerts resource={sites} what="sites" />

        {sites.busy ? (
          <LoadingState label="Loading sites" rows={2} />
        ) : sites.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconSites size={18} />}
            title={query.trim() ? 'No sites match this search' : 'No sites for this customer yet'}
            action={
              query.trim() ? (
                <button type="button" className="btn" onClick={() => setQuery('')}>
                  Clear search
                </button>
              ) : (
                <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                  <IconPlus size={15} /> Add the first site
                </button>
              )
            }
          >
            {query.trim()
              ? 'Try a shorter search, or another customer.'
              : 'Without a site there is nowhere to install an asset.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Site</th>
                    <th scope="col">Added</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((site) => (
                    <tr key={site.id}>
                      <th scope="row" data-label="Site">
                        {renaming === site.id ? (
                          <form onSubmit={onRename} className="row">
                            <input
                              className="input"
                              aria-label={`Rename ${site.name}`}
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
                          <Link href={`/sites/${site.id}`}>{site.name}</Link>
                        )}
                      </th>
                      <td data-label="Added" className="muted nowrap">
                        {day(site.createdAt)}
                      </td>
                      <td data-label="Status">
                        <Badge tone={site.archivedAt ? 'muted' : 'success'} dot>
                          {site.archivedAt ? 'Archived' : 'Active'}
                        </Badge>
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <Link className="btn btn--sm btn--primary" href={`/sites/${site.id}`}>
                            Open
                          </Link>
                          <RowMenu label={`More actions for ${site.name}`}>
                            <Link href={`/locations?siteId=${site.id}`}>Locations</Link>
                            <a href={`/sites/${site.id}/report`} target="_blank" rel="noreferrer">
                              Site report
                            </a>
                            <a href={`/sites/${site.id}/report.pdf`}>Report PDF</a>
                            <button
                              type="button"
                              onClick={() => {
                                setRenaming(site.id);
                                setRenameTo(site.name);
                              }}
                            >
                              Rename
                            </button>
                            <ArchiveButton
                              resource="site"
                              id={site.id}
                              archivedAt={site.archivedAt}
                              onDone={() => sites.reload()}
                              onError={setMessage}
                            />
                          </RowMenu>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={sites.page}
                atFirstPage={sites.atFirstPage}
                onNext={sites.next}
                onPrevious={sites.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
