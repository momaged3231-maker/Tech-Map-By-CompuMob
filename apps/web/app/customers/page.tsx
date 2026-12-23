'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/session-client';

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
  const [needsMfa, setNeedsMfa] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    const response = await apiFetch('/api/v1/customers');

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
      }
      setBusy(false);
      return;
    }

    const body = (await response.json()) as { data: Customer[] };
    setCustomers(body.data);
    setBusy(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const response = await apiFetch('/api/v1/customers', {
      method: 'POST',
      body: JSON.stringify({ name: trimmed }),
    });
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

      <form onSubmit={onCreate}>
        <label htmlFor="name">New customer</label>{' '}
        <input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
        <button type="submit">Add</button>
      </form>

      {error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      ) : null}

      {busy ? (
        <p>Loading…</p>
      ) : customers.length === 0 ? (
        <p>No customers yet.</p>
      ) : (
        <ul>
          {customers.map((customer) => (
            <li key={customer.id}>
              {customer.name} <small>({new Date(customer.createdAt).toLocaleDateString()})</small>
            </li>
          ))}
        </ul>
      )}

      <p>
        <a href="/mfa">Two-factor</a> · <a href="/signin">Sign in</a>
      </p>
    </main>
  );
}
