'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/session-client';

interface Customer {
  id: string;
  name: string;
  createdAt: string;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    const response = await apiFetch('/api/v1/customers');
    if (response.status === 401 || response.status === 403) {
      setError('Sign in again to continue.');
      setBusy(false);
      return;
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
      setError(body.error?.code === 'SERVICE_UNAVAILABLE' ? 'The API has no database configured.' : 'Could not load customers.');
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
    const body = (await response.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    setError(
      body.error?.code === 'PERMISSION_DENIED'
        ? 'Your role cannot create customers.'
        : (body.error?.message ?? 'Could not create the customer.'),
    );
  }

  return (
    <main>
      <h1>Customers</h1>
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
        <a href="/signin">Sign in</a>
      </p>
    </main>
  );
}
