'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CONNECTION_KINDS, type ConnectionKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { ArchiveButton } from '../../components/archive-button';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';
import { DefaultFilterNote } from '../../components/screen-state';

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
  archivedAt: string | null;
}

export default function ConnectionsPage() {
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  // Every site the caller can see, asked for at the same time as the customer list rather
  // than after it. The customer filter is applied here, so the screen still behaves as one
  // that fetched its sites per customer - it just does not wait two round trips to do it.
  const sites = useEntityPicker<Site>('/api/v1/sites');
  const [siteId, setSiteId] = useState('');

  // The site list is unfiltered by the API (one request, in parallel with the customer list);
  // the customer still narrows it here, so a screen shows the same sites it always did.
  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  // Whether a person picked the site, as opposed to the screen opening on the first one.
  const [siteChosen, setSiteChosen] = useState(false);
  const [query, setQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const connections = usePagedApi<Connection>(
    siteId ? `/api/v1/connections?siteId=${siteId}&q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}` : null,
  );
  const assets = useEntityPicker<Asset>(siteId ? `/api/v1/assets?siteId=${siteId}` : null);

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
    const first = siteOptions[0];
    if (!siteId && first) setSiteId(first.id);
  }, [siteOptions, siteId]);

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
  const defaultSite = siteOptions.find((site) => site.id === siteId)?.name;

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
        <EntityPicker
          id="customer"
          label="Customer"
          source={customers}
          value={customerId}
          onChange={(next) => {
            setCustomerId(next);
            setSiteId('');
          }}
        />{' '}
        <label htmlFor="site">Site</label>{' '}
        <EntityPicker
          id="site"
          label="Site"
          source={{ ...sites, data: siteOptions }}
          value={siteId}
          onChange={(next) => {
            setSiteChosen(true);
            setSiteId(next);
          }}
        />
      </p>

      {!siteChosen && defaultSite ? (
        <DefaultFilterNote what="connections" filter="site" value={defaultSite} />
      ) : null}

      <form onSubmit={onCreate}>
        {[0, 1].map((index) => (
          <span key={index}>
            <label htmlFor={`end-asset-${index}`}>End {index + 1}</label>{' '}
            <EntityPicker
              id={`end-asset-${index}`}
              label={`End ${index + 1} asset`}
              source={assets}
              value={endAssets[index] ?? ''}
              onChange={(value) => {
                setEndAssets((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
                setEndInterfaces((current) => (index === 0 ? ['', current[1]] : [current[0], '']));
                void loadInterfaces(value);
              }}
              nameOf={(asset) => `${asset.assetTag} ${asset.name}`}
              emptyLabel="Asset…"
            />{' '}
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
              <ArchiveButton
                resource="connection"
                id={connection.id}
                archivedAt={connection.archivedAt}
                onDone={() => connections.reload()}
                onError={setMessage}
              />{' '}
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
        <Link href="/networks">Networks</Link> · <Link href="/assets">Assets</Link> · <Link href="/diagrams">Diagrams</Link>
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
      <Pager page={connections.page} atFirstPage={connections.atFirstPage} onNext={connections.next} onPrevious={connections.previous} />
    </main>
  );
}
