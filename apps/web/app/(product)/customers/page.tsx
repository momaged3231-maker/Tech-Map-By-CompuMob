'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { CustomerSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { ArchiveButton } from '@/components/archive-button';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
  Segmented,
  Toolbar,
} from '@/components/ui';
import { IconCustomers, IconPlus } from '@/components/ui/icons';
import { ApiConfigError, apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * Customers: the front door of the product.
 *
 * Every row comes from GET /v1/customers with the search term and the archived view the
 * reader chose, the page comes from the API's own page block, and archive/restore calls the
 * endpoints that already exist. Nothing is filtered or sorted in the browser, so what the
 * screen says about the data is what the API said.
 */
export default function CustomersPage() {
  useBreadcrumbs([{ label: 'Customers' }]);

  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'all'>('active');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [locationText, setLocationText] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const includeArchived = view === 'all';
  const customers = usePagedApi<CustomerSummary>(
    `/api/v1/customers?q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}`,
  );

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError('');
    setMessage('');

    let response: Response;
    try {
      response = await apiFetch('/api/v1/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmed,
          mobile: mobile.trim() || null,
          locationText: locationText.trim() || null,
        }),
      });
    } catch (caught) {
      setError(
        caught instanceof ApiConfigError
          ? caught.message
          : 'The API did not answer. Try again in a moment.',
      );
      return;
    }

    if (response.status === 201) {
      setName('');
      setMobile('');
      setLocationText('');
      setCreating(false);
      setMessage(`Added ${trimmed}.`);
      customers.reload();
      return;
    }

    const problem = await readApiError(response);
    setError(
      problem.code === 'PERMISSION_DENIED'
        ? 'Your role cannot create customers.'
        : (problem.message ?? 'Could not create the customer.'),
    );
  }

  const rows = customers.data ?? [];
  const filtered = query.trim().length > 0 || includeArchived;

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Every client in this tenant. Open one to see its sites and the assets on each site."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating((open) => !open)}
            aria-expanded={creating}
          >
            <IconPlus size={15} /> New customer
          </button>
        }
      />

      {creating ? (
        <Card>
          <CardHead title="Add a customer" sub="A customer owns sites; sites own assets." />
          <CardBody>
            <form onSubmit={onCreate} className="form-grid">
              <Field label="Customer name" htmlFor="customer-name">
                <input
                  id="customer-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Mirage Bay Resort"
                  required
                  autoFocus
                />
              </Field>
              <Field
                label="Mobile"
                htmlFor="customer-mobile"
                hint="The client's number, as they gave it. Optional."
              >
                <input
                  id="customer-mobile"
                  className="input"
                  type="tel"
                  value={mobile}
                  onChange={(event) => setMobile(event.target.value)}
                  maxLength={40}
                  placeholder="+20 101 512 7005"
                />
              </Field>
              <Field
                label="Map link"
                htmlFor="customer-location"
                hint="Paste a Google Maps link, or type the address. Coordinates are read from the link, so the map opens without any key. This is the customer's pin on the map, not a room in one of their sites."
              >
                <input
                  id="customer-location"
                  className="input"
                  value={locationText}
                  onChange={(event) => setLocationText(event.target.value)}
                  maxLength={500}
                  placeholder="https://maps.google.com/?q=24.7136,46.6753"
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary">
                  Add customer
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setCreating(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {message ? <p className="toast" role="status">{message}</p> : null}
      {error ? (
        <div className="alert alert--error" role="alert">
          <div className="alert__body">{error}</div>
        </div>
      ) : null}

      <Toolbar>
        <SearchInput
          inline
          value={query}
          onChange={setQuery}
          placeholder="Search customers"
          label="Search customers by name"
        />
        <Segmented
          label="Which customers"
          value={view}
          onChange={setView}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="toolbar__end">
          <span className="small muted">
            {customers.busy ? 'Loading…' : `${rows.length} shown`}
          </span>
        </div>
      </Toolbar>

      <Card>
        <ResourceAlerts resource={customers} what="customers" />

        {customers.busy ? (
          <LoadingState label="Loading customers" />
        ) : customers.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconCustomers size={18} />}
            title={filtered ? 'No customers match this view' : 'No customers yet'}
            action={
              filtered ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQuery('');
                    setView('active');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                  <IconPlus size={15} /> Add the first customer
                </button>
              )
            }
          >
            {filtered
              ? 'Try a shorter search, or switch to All to include archived customers.'
              : 'Sites, projects and assets all hang off a customer.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Added</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="table__actions">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((customer) => (
                  <tr key={customer.id}>
                    <th scope="row" data-label="Customer">
                      <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
                    </th>
                    <td data-label="Added" className="muted nowrap">
                      {day(customer.createdAt)}
                    </td>
                    <td data-label="Status">
                      <Badge tone={customer.archivedAt ? 'muted' : 'success'} dot>
                        {customer.archivedAt ? 'Archived' : 'Active'}
                      </Badge>
                    </td>
                    <td data-label="Actions" className="table__actions">
                      <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                        <Link className="btn btn--sm btn--primary" href={`/customers/${customer.id}`}>
                          Open
                        </Link>
                        <ArchiveButton
                          resource="customer"
                          id={customer.id}
                          archivedAt={customer.archivedAt}
                          onDone={() => {
                            setMessage(
                              customer.archivedAt
                                ? `Restored ${customer.name}.`
                                : `Archived ${customer.name}.`,
                            );
                            customers.reload();
                          }}
                          onError={setError}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rows.length > 0 ? (
          <div className="card__foot">
            <Pager
              page={customers.page}
              atFirstPage={customers.atFirstPage}
              onNext={customers.next}
              onPrevious={customers.previous}
            />
          </div>
        ) : null}
      </Card>
    </>
  );
}
