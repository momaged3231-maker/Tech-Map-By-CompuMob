'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { ArchiveButton } from '../../components/archive-button';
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
  createdAt: string;
  archivedAt: string | null;
}

export default function SitesPage() {
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  const [query, setQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const sites = usePagedApi<Site>(
    customerId ? `/api/v1/sites?customerId=${customerId}&q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}` : null,
  );

  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameTo, setRenameTo] = useState('');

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

  return (
    <main>
      <h1>Sites</h1>

      {customers.needsMfa || sites.needsMfa ? (
        <p role="alert">
          Your role needs two-factor authentication before it can change anything. <Link href="/mfa">Set up or verify</Link>.
        </p>
      ) : null}

      {customers.needsSignIn || sites.needsSignIn ? (
        <p role="alert">
          You are signed out. <Link href="/signin">Sign in</Link>.
        </p>
      ) : null}

      {customers.error || sites.error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {customers.error || sites.error}{' '}
          {customers.canRetry || sites.canRetry ? (
            <button
              type="button"
              onClick={() => {
                customers.reload();
                sites.reload();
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
          onChange={setCustomerId}
        />
      </p>

      <form onSubmit={onCreate}>
        <label htmlFor="name">New site</label>{' '}
        <input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />{' '}
        <button type="submit">Add</button>
      </form>

      {sites.busy ? (
        <p>Loading…</p>
      ) : (sites.data ?? []).length === 0 ? (
        <p>No sites for this customer yet.</p>
      ) : (
        <ul>
          {(sites.data ?? []).map((site) => (
            <li key={site.id}>
              <ArchiveButton
                resource="site"
                id={site.id}
                archivedAt={site.archivedAt}
                onDone={() => sites.reload()}
                onError={setMessage}
              />{' '}
              {renaming === site.id ? (
                <form onSubmit={onRename}>
                  <input
                    aria-label={`Rename ${site.name}`}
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
                  {site.name}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setRenaming(site.id);
                      setRenameTo(site.name);
                    }}
                  >
                    Rename
                  </button>{' '}
                  <Link href={`/locations?siteId=${site.id}`}>Locations</Link>{' '}
                  <a href={`/sites/${site.id}/report`} target="_blank" rel="noreferrer">
                    Report
                  </a>{' '}
                  <a href={`/sites/${site.id}/report.pdf`}>PDF</a>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <p>
        <Link href="/customers">Customers</Link> · <Link href="/projects">Projects</Link> · <Link href="/locations">Locations</Link> · <Link href="/assets">Assets</Link> · <Link href="/audit">Activity</Link>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <p>
        <label>
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(event) => setIncludeArchived(event.target.checked)}
          />{' '}
          Show archived
        </label>
      </p>
      <Pager page={sites.page} atFirstPage={sites.atFirstPage} onNext={sites.next} onPrevious={sites.previous} />
    </main>
  );
}
