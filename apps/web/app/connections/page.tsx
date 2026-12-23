'use client';

import { useEffect, useState } from 'react';
import { CONNECTION_KINDS, type ConnectionKind } from '@techmap/contracts';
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

interface Asset {
  id: string;
  assetTag: string;
  name: string;
}

interface NetInterface {
  id: string;
  assetId: string;
  name: string;
}

interface Endpoint {
  id: string;
  position: number;
  interfaceId: string | null;
  assetId: string | null;
}

interface Connection {
  id: string;
  kind: ConnectionKind;
  label: string | null;
  notes: string | null;
  provenance: string;
  endpoints: Endpoint[];
}

export default function ConnectionsPage() {
  const customers = useApi<Customer[]>('/api/v1/customers?limit=100');
  const [customerId, setCustomerId] = useState('');
  const sites = useApi<Site[]>(customerId ? `/api/v1/sites?customerId=${customerId}&limit=100` : null);
  const [siteId, setSiteId] = useState('');
  const [query, setQuery] = useState('');
  const connections = usePagedApi<Connection>(
    siteId ? `/api/v1/connections?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );
  const assets = useApi<Asset[]>(siteId ? `/api/v1/assets?siteId=${siteId}&limit=100` : null);

  const [endAssets, setEndAssets] = useState<[string, string]>(['', '']);
  const [endInterfaces, setEndInterfaces] = useState<[string, string]>(['', '']);
  const [interfaces, setInterfaces] = useState<Record<string, NetInterface[]>>({});
  const [kind, setKind] = useState<ConnectionKind>('physical');
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

  async function loadInterfaces(assetId: string) {
    if (!assetId || interfaces[assetId]) return;
    try {
      const response = await apiFetch(`/api/v1/interfaces?assetId=${assetId}`);
      if (response.ok) {
        const body = (await response.json()) as { data: NetInterface[] };
        setInterfaces((current) => ({ ...current, [assetId]: body.data }));
      }
    } catch {
      // Leave the select empty; the asset end still works on its own.
    }
  }

  function describe(endpoint: Endpoint): string {
    if (endpoint.interfaceId) return `interface ${endpoint.interfaceId.slice(0, 8)}`;
    if (endpoint.assetId) {
      const asset = (assets.data ?? []).find((candidate) => candidate.id === endpoint.assetId);
      return asset ? `${asset.assetTag} ${asset.name}` : endpoint.assetId;
    }
    return 'unknown end';
  }

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!endAssets[0] || !endAssets[1]) return;
    setMessage('');

    const endpoints = [
      { assetId: endAssets[0], interfaceId: endInterfaces[0] || null },
      { assetId: endAssets[1], interfaceId: endInterfaces[1] || null },
    ];

    try {
      const response = await apiFetch('/api/v1/connections', {
        method: 'POST',
        body: JSON.stringify({ kind, label: label.trim() || null, endpoints }),
      });
      if (response.status === 201) {
        setEndAssets(['', '']);
        setEndInterfaces(['', '']);
        setLabel('');
        connections.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot document connections.'
          : (problem.message ?? 'Could not record the connection.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const failure = customers.error || sites.error || connections.error || assets.error;

  return (
    <main>
      <h1>Connections</h1>

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          <button
            type="button"
            onClick={() => {
              customers.reload();
              sites.reload();
              connections.reload();
              assets.reload();
            }}
          >
            Try again
          </button>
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
        {[0, 1].map((index) => (
          <span key={index}>
            <label htmlFor={`end-asset-${index}`}>End {index + 1}</label>{' '}
            <select
              id={`end-asset-${index}`}
              value={endAssets[index]}
              onChange={(event) => {
                const value = event.target.value;
                setEndAssets((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
                setEndInterfaces((current) => (index === 0 ? ['', current[1]] : [current[0], '']));
                void loadInterfaces(value);
              }}
            >
              <option value="">Asset…</option>
              {(assets.data ?? []).map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.assetTag} {asset.name}
                </option>
              ))}
            </select>{' '}
            <select
              aria-label={`End ${index + 1} interface`}
              value={endInterfaces[index]}
              onChange={(event) => {
                const value = event.target.value;
                setEndInterfaces((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
              }}
            >
              <option value="">Whole asset</option>
              {(interfaces[endAssets[index] ?? ''] ?? []).map((iface) => (
                <option key={iface.id} value={iface.id}>
                  {iface.name}
                </option>
              ))}
            </select>{' '}
          </span>
        ))}
        <label htmlFor="kind">Kind</label>{' '}
        <select id="kind" value={kind} onChange={(event) => setKind(event.target.value as ConnectionKind)}>
          {CONNECTION_KINDS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>{' '}
        <input aria-label="Label" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={200} placeholder="Label" />{' '}
        <button type="submit">Add connection</button>
      </form>

      {connections.busy ? (
        <p>Loading…</p>
      ) : (connections.data ?? []).length === 0 ? (
        <p>No connections documented for this site yet.</p>
      ) : (
        <ul>
          {(connections.data ?? []).map((connection) => (
            <li key={connection.id}>
              {connection.label ? <strong>{connection.label}</strong> : <strong>{connection.kind}</strong>}{' '}
              <small>
                {connection.endpoints
                  .slice()
                  .sort((left, right) => left.position - right.position)
                  .map(describe)
                  .join(' ↔ ')}
              </small>{' '}
              <small>({connection.provenance})</small>
            </li>
          ))}
        </ul>
      )}

      <p>
        <a href="/networks">Networks</a> · <a href="/assets">Assets</a> · <a href="/diagrams">Diagrams</a>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={connections.page} atFirstPage={connections.atFirstPage} onNext={connections.next} onPrevious={connections.previous} />
    </main>
  );
}
