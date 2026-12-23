'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiConfigError, ApiNetworkError, apiFetch } from '../../lib/session-client';

interface Customer {
  id: string;
  name: string;
  createdAt: string;
}

interface ApiError {
  code?: string;
  message?: string;
}

async function readError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as { error?: ApiError };
  return body.error ?? {};
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busy, setBusy] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    setCanRetry(false);
    setNeedsMfa(false);
    setNeedsSignIn(false);

    let response: Response;
    try {
      response = await apiFetch(`/api/v1/customers${includeArchived ? '?includeArchived=true' : ''}`);
    } catch (caught) {
      // Never leave the page on "Loading…": a missing API origin and an unreachable
      // API are different problems with different fixes.
      if (caught instanceof ApiConfigError) {
        setError(caught.message);
      } else if (caught instanceof ApiNetworkError) {
        setError('The API did not answer. It may be down or the address may be wrong.');
        setCanRetry(true);
      } else {
        setError('Something went wrong while loading customers.');
        setCanRetry(true);
      }
      setBusy(false);
      return;
    }

    if (!response.ok) {
      const problem = await readError(response);
      if (problem.code === 'MFA_REQUIRED') {
        setNeedsMfa(true);
      } else if (response.status === 401) {
        setNeedsSignIn(true);
      } else if (problem.code === 'TENANT_REQUIRED' || problem.code === 'TENANT_FORBIDDEN') {
        setError('Your account has no active tenant yet.');
      } else if (problem.code === 'SERVICE_UNAVAILABLE') {
        setError('The API has no database configured.');
      } else {
        setError(problem.message ?? 'Could not load customers.');
        setCanRetry(true);
      }
      setBusy(false);
      return;
    }

    const body = (await response.json()) as { data: Customer[] };
    setCustomers(body.data);
    setBusy(false);
  }, [includeArchived]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError('');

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
      setCanRetry(true);
      return;
    }

    if (response.status === 201) {
      setName('');
      await load();
      return;
    }

    const problem = await readError(response);
    if (problem.code === 'MFA_REQUIRED') {
      setNeedsMfa(true);
      return;
    }
    setError(
      problem.code === 'PERMISSION_DENIED'
        ? 'Your role cannot create customers.'
        : (problem.message ?? 'Could not create the customer.'),
    );
  }

  return (
    <main>
      <h1>Customers</h1>

      {needsMfa ? (
        <p role="alert">
          Your role needs two-factor authentication before it can change anything.{' '}
          <a href="/mfa">Set up or verify your authenticator</a>.
        </p>
      ) : null}

      {needsSignIn ? (
        <p role="alert">
          You are signed out. <a href="/signin">Sign in</a>.
        </p>
      ) : null}

      {error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}{' '}
          {canRetry ? (
            <button type="button" onClick={() => void load()}>
              Try again
            </button>
          ) : null}
        </p>
      ) : null}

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

      <form onSubmit={onCreate}>
        <label htmlFor="name">New customer</label>{' '}
        <input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
        <button type="submit">Add</button>
      </form>

      {busy ? (
        <p>Loading…</p>
      ) : customers.length === 0 ? (
        <p>No customers yet.</p>
      ) : (
        <ul>
          {customers.map((customer) => (
            <li key={customer.id}>
              {customer.name} <small>({new Date(customer.createdAt).toLocaleDateString()})</small>{' '}
              <button
                type="button"
                onClick={() =>
                  void apiFetch(`/api/v1/archive/customer/${customer.id}`, { method: 'POST' })
                    .then(() => load())
                    .catch(() => setError('The API did not answer. Try again in a moment.'))
                }
              >
                Archive
              </button>
            </li>
          ))}
        </ul>
      )}

      <p>
        <a href="/projects">Projects</a> · <a href="/sites">Sites</a> · <a href="/locations">Locations</a> · <a href="/assets">Assets</a> · <a href="/documents">Documents</a> · <a href="/diagrams">Diagrams</a> · <a href="/networks">Networks</a> · <a href="/connections">Connections</a> · <a href="/members">Members</a> ·{' '}
        <a href="/mfa">Two-factor</a> · <a href="/signin">Sign in</a>
      </p>
    </main>
  );
}
