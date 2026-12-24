'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { CustomerSummary } from '@techmap/contracts';
import { AppShell } from '../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../components/screen-state';
import { ArchiveButton } from '../../components/archive-button';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';
import { ApiConfigError, apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';

const added = (value: string) => new Date(value).toLocaleDateString();

/**
 * Customers: the front door of the product.
 *
 * Everything on this screen is real: the rows come from GET /v1/customers with the
 * search term and the archived flag the reader chose, the row count and the next page
 * come from the API's own page block, and archive/restore calls the archive endpoints
 * that already exist. Nothing is sorted or filtered in the browser, so what the page
 * says about the data is what the API said.
 */
export default function CustomersPage() {
  const [query, setQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const customers = usePagedApi<CustomerSummary>(
    `/api/v1/customers?q=${encodeURIComponent(query)}${
      includeArchived ? '&includeArchived=true' : ''
    }`,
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
        body: JSON.stringify({ name: trimmed }),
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
  const searching = query.trim().length > 0 || includeArchived;

  return (
    <AppShell>
      <div className="page-head">
        <div>
          <h1>Customers</h1>
          <p className="page-sub">
            Every customer in this tenant. Open one to see its sites and the assets on each
            site.
          </p>
        </div>
      </div>

      <section>
        <h2>Find a customer</h2>

        <div className="screen-toolbar">
          <SearchBox placeholder="Search customers by name" onSearch={setQuery} />
          <label className="check-row">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(event) => setIncludeArchived(event.target.checked)}
            />{' '}
            Show archived
          </label>
        </div>

        <ScreenAlerts resource={customers} what="customers" />

        {customers.busy ? (
          <LoadingNote what="customers" />
        ) : rows.length === 0 ? (
          <EmptyState
            title={searching ? 'No customers match this view' : 'No customers yet'}
          >
            <p>
              {searching
                ? 'Clear the search, or include archived customers, to see more.'
                : 'Add the first customer below. Sites, projects and assets all hang off a customer.'}
            </p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
                <thead>
                  <tr>
                    <th scope="col">Customer</th>
                    <th scope="col">Added</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((customer) => (
                    <tr key={customer.id}>
                      <th scope="row">
                        <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
                      </th>
                      <td data-label="Added">{added(customer.createdAt)}</td>
                      <td data-label="Status">
                        <span className="badge" data-tone={customer.archivedAt ? 'muted' : 'success'}>
                          {customer.archivedAt ? 'Archived' : 'Active'}
                        </span>
                      </td>
                      <td data-label="Actions" className="row-actions">
                        <Link href={`/customers/${customer.id}`}>Open</Link>{' '}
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={customers.page}
              atFirstPage={customers.atFirstPage}
              onNext={customers.next}
              onPrevious={customers.previous}
            />
          </>
        )}
      </section>

      <section>
        <h2>Add a customer</h2>
        <form onSubmit={onCreate}>
          <label htmlFor="customer-name">Customer name</label>
          <input
            id="customer-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            required
          />
          <button type="submit">Add customer</button>
        </form>
        {message ? <p role="status">{message}</p> : null}
        {error ? <p role="alert">{error}</p> : null}
      </section>
    </AppShell>
  );
}
