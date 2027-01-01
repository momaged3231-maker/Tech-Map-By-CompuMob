'use client';

import { useState } from 'react';
import Link from 'next/link';
import { type ConnectionKind } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { usePagedApi } from '@/lib/use-api';
import { useEntityPicker } from '@/components/entity-picker';
import { ArchiveButton } from '@/components/archive-button';
import { RowMenu } from '@/components/ui/menu';
import { Pager } from '@/components/pager';
import { SiteScopeFields, useSiteScope } from '@/components/site-scope';
import {
  Badge,
  Card,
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

  const [message, setMessage] = useState('');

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

  const rows = connections.data ?? [];

  return (
    <>
      <PageHeader
        title="Connections"
        subtitle="What is plugged into what: patch leads, uplinks and cross-connects."
      />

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
              <Link className="btn btn--primary" href={scope.siteId ? `/sites/${scope.siteId}` : '/sites'}>
                <IconPlus size={15} /> Open a site to record one
              </Link>
            }
          >
            {query.trim()
              ? 'Try a shorter search, or clear the site filter.'
              : 'A connection is two ends: an asset or one of its interfaces at each side. Record it from the site it is on.'}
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
