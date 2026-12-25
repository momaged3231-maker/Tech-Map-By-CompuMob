'use client';

import { useState } from 'react';
import { CONNECTION_KINDS, type ConnectionKind } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { ArchiveButton } from '@/components/archive-button';
import { RowMenu } from '@/components/ui/menu';
import { Pager } from '@/components/pager';
import { SiteScopeFields, useSiteScope } from '@/components/site-scope';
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
  StatusPill,
} from '@/components/ui';
import { IconConnections, IconPlus } from '@/components/ui/icons';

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
  assetTag?: string | null;
  assetName?: string | null;
  interfaceName?: string | null;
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

/**
 * Connections: what is plugged into what.
 *
 * A connection is two ends, and the screen shows it that way - end A, an arrow, end B - so a
 * patch lead reads as a patch lead rather than as a row of ids. The scope opens on all sites
 * because a connection documented on the other site is not a missing connection.
 */
export default function ConnectionsPage() {
  useBreadcrumbs([{ label: 'Connections' }]);

  const scope = useSiteScope({ allSites: true });
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'all'>('active');
  const includeArchived = view === 'all';
  const connections = usePagedApi<Connection>(
    `/api/v1/connections?${scope.siteQuery}q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}`,
  );
  const assets = useEntityPicker<Asset>(scope.siteId ? `/api/v1/assets?siteId=${scope.siteId}` : null);

  const [creating, setCreating] = useState(false);
  const [endAssets, setEndAssets] = useState<[string, string]>(['', '']);
  const [endInterfaces, setEndInterfaces] = useState<[string, string]>(['', '']);
  const [interfaces, setInterfaces] = useState<Record<string, NetInterface[]>>({});
  const [kind, setKind] = useState<ConnectionKind>('physical');
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState('');

  async function loadInterfaces(assetId: string) {
    if (!assetId || interfaces[assetId]) return;
    try {
      const response = await apiFetch(`/api/v1/interfaces?assetId=${assetId}`);
      if (response.ok) {
        const body = (await response.json()) as { data: NetInterface[] };
        setInterfaces((current) => ({ ...current, [assetId]: body.data }));
      }
    } catch {
      // Leave the interface list empty; the asset end still works on its own.
    }
  }

  /**
   * One end, in the words a person uses: the asset and the port.
   *
   * The server resolves both names onto the endpoint, so this works for a connection on a site
   * that is not the one currently picked - which is the whole reason the list opens on all
   * sites. It falls back to the asset list, then to the id, and only then admits it does not
   * know: an end that has been deleted should read as unknown rather than as a uuid.
   */
  function describe(endpoint: Endpoint): string {
    const asset =
      endpoint.assetTag || endpoint.assetName
        ? [endpoint.assetTag, endpoint.assetName].filter(Boolean).join(' ')
        : ((assets.data ?? []).find((candidate) => candidate.id === endpoint.assetId)?.name ?? '');

    if (endpoint.interfaceName) {
      return asset ? `${asset} · ${endpoint.interfaceName}` : endpoint.interfaceName;
    }

    if (asset) return asset;

    if (endpoint.assetId) return `asset ${endpoint.assetId.slice(0, 8)}`;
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
        setCreating(false);
        setMessage('Connection recorded.');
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

  const rows = connections.data ?? [];

  return (
    <>
      <PageHeader
        title="Connections"
        subtitle="What is plugged into what: patch leads, uplinks and cross-connects."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setCreating((open) => !open)}
            aria-expanded={creating}
          >
            <IconPlus size={15} /> New connection
          </button>
        }
      />

      {creating ? (
        <Card>
          <CardHead
            title="Record a connection"
            sub={
              scope.siteId
                ? 'Both ends belong to the assets on the selected site.'
                : 'Choose a site first: the ends are assets on one site.'
            }
          />
          <CardBody>
            <form onSubmit={onCreate} className="form-grid">
              {[0, 1].map((index) => (
                <Field
                  key={index}
                  label={`End ${index + 1}`}
                  htmlFor={`end-asset-${index}`}
                  hint="Pick an asset, then one of its interfaces."
                >
                  <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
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
                      emptyLabel="Choose an asset"
                    />
                    <select
                      className="select"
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
                    </select>
                  </div>
                </Field>
              ))}
              <Field label="Kind" htmlFor="connection-kind">
                <select
                  id="connection-kind"
                  className="select"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as ConnectionKind)}
                >
                  {CONNECTION_KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Label" htmlFor="connection-label" hint="Optional: a cable number or a note.">
                <input
                  id="connection-label"
                  className="input"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  maxLength={200}
                />
              </Field>
              <div className="row">
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={!scope.siteId || !endAssets[0] || !endAssets[1]}
                >
                  Record connection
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
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search connections" />}
        active={[
          ...(scope.chosenSite
            ? [
                {
                  key: 'site',
                  label: 'Site',
                  value: scope.chosenSite.name,
                  onClear: () => scope.setSiteId(''),
                },
              ]
            : []),
          ...(includeArchived
            ? [{ key: 'view', label: 'Status', value: 'With archived', onClear: () => setView('active') }]
            : []),
        ]}
        summary={<span className="small muted">{connections.busy ? 'Loading…' : `${rows.length} shown`}</span>}
        panel={
          <>
            <SiteScopeFields scope={scope} allSites />
            <Field label="Status" htmlFor="connections-view">
              <Segmented
                label="Which connections"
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

      <Card>
        <CardHead
          title="Documented connections"
          sub={scope.chosenSite ? undefined : 'Across every site this account can see.'}
        />
        <ResourceAlerts resource={connections} what="connections" />

        {connections.busy ? (
          <LoadingState label="Loading connections" rows={3} />
        ) : connections.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconConnections size={18} />}
            title={query.trim() ? 'No connections match this search' : 'No connections documented yet'}
            action={
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                <IconPlus size={15} /> Record the first connection
              </button>
            }
          >
            {query.trim()
              ? 'Try a shorter search, or clear the site filter.'
              : 'A connection is two ends: an asset or one of its interfaces at each side.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Connection</th>
                    <th scope="col">Ends</th>
                    <th scope="col">Source</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((connection) => {
                    const ends = connection.endpoints
                      .slice()
                      .sort((left, right) => left.position - right.position)
                      .map(describe);
                    return (
                      <tr key={connection.id}>
                        <th scope="row" data-label="Connection">
                          {connection.label ?? <span className="muted">{connection.kind}</span>}
                          {connection.label ? (
                            <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                              {connection.kind}
                            </span>
                          ) : null}
                        </th>
                        {/* Two ends with names on them are longer than a phone is wide, so
                            the cell wraps instead of running off the card. */}
                        <td data-label="Ends" className="mono" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                          {ends.join(' ↔ ')}
                        </td>
                        <td data-label="Source">
                          <Badge>{connection.provenance}</Badge>
                        </td>
                        <td data-label="Status">
                          <StatusPill status={connection.archivedAt ? 'archived' : 'active'} />
                        </td>
                        <td data-label="Actions" className="table__actions">
                          {/* A connection has no primary action of its own - reading it is the
                              point - so its one action lives in the overflow, where every other
                              row keeps its secondary actions. */}
                          <RowMenu label={`More actions for this ${connection.kind} connection`}>
                            <ArchiveButton
                              resource="connection"
                              id={connection.id}
                              archivedAt={connection.archivedAt}
                              onDone={() => connections.reload()}
                              onError={setMessage}
                            />
                          </RowMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={connections.page}
                atFirstPage={connections.atFirstPage}
                onNext={connections.next}
                onPrevious={connections.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
