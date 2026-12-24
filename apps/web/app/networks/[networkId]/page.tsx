'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { NetworkSummary, SegmentSummary, SiteSummary } from '@techmap/contracts';
import { AppShell } from '../../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../../components/screen-state';
import { Pager } from '../../../components/pager';
import { useApi, usePagedApi } from '../../../lib/use-api';

/**
 * One network: what it is, where it runs, and the segments inside it.
 *
 * The segment list is the useful part: a CIDR is what a technician recognises, and
 * searching for one lands here.
 */
export default function NetworkDetailPage() {
  const params = useParams<{ networkId: string }>();
  const networkId = params?.networkId ?? '';

  const network = useApi<NetworkSummary>(networkId ? `/api/v1/networks/${networkId}` : null);
  const site = useApi<SiteSummary>(
    network.data?.siteId ? `/api/v1/sites/${network.data.siteId}` : null,
  );
  const segments = usePagedApi<SegmentSummary>(
    networkId ? `/api/v1/network-segments?networkId=${networkId}` : null,
  );

  const record = network.data;
  const segmentRows = segments.data ?? [];

  return (
    <AppShell>
      <p className="breadcrumb">
        <Link href="/networks">Networks</Link> / {record?.name ?? 'Network'}
      </p>

      <div className="page-head">
        <div>
          <h1>{record?.name ?? 'Network'}</h1>
          {record ? <p className="page-sub">{record.kind.toUpperCase()}</p> : null}
        </div>
      </div>

      <ScreenAlerts resource={network} what="this network" />
      {network.busy ? <LoadingNote what="this network" /> : null}

      {record ? (
        <section>
          <h2>Details</h2>
          <dl className="meta-grid">
            <div>
              <dt>Kind</dt>
              <dd>{record.kind}</dd>
            </div>
            <div>
              <dt>Provenance</dt>
              <dd>{record.provenance}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="badge" data-tone={record.archivedAt ? 'muted' : 'success'}>
                  {record.archivedAt ? 'Archived' : 'Active'}
                </span>
              </dd>
            </div>
            <div>
              <dt>Network ID</dt>
              <dd>
                <code>{record.id}</code>
              </dd>
            </div>
          </dl>
          {record.description ? <p className="page-sub">{record.description}</p> : null}
        </section>
      ) : null}

      <section>
        <h2>Site</h2>
        <ScreenAlerts resource={site} what="the site" />
        {site.busy ? (
          <LoadingNote what="the site" />
        ) : site.data ? (
          <p>
            <Link href={`/sites/${site.data.id}`}>{site.data.name}</Link>
          </p>
        ) : record && !record.siteId ? (
          <p className="page-sub">
            This network is tenant-wide: a WAN or a VPN that does not belong to one site.
          </p>
        ) : null}
      </section>

      <section>
        <h2>Segments</h2>
        <ScreenAlerts resource={segments} what="the segments" />

        {segments.busy ? (
          <LoadingNote what="segments" />
        ) : segmentRows.length === 0 ? (
          <EmptyState title="No segments in this network yet">
            <p>A segment is one CIDR: the part of the network that shares an address range.</p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
                <thead>
                  <tr>
                    <th scope="col">Segment</th>
                    <th scope="col">CIDR</th>
                    <th scope="col">Gateway</th>
                  </tr>
                </thead>
                <tbody>
                  {segmentRows.map((segment) => (
                    <tr key={segment.id}>
                      <th scope="row">{segment.name}</th>
                      <td data-label="CIDR">{segment.cidr}</td>
                      <td data-label="Gateway">{segment.gateway ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={segments.page}
              atFirstPage={segments.atFirstPage}
              onNext={segments.next}
              onPrevious={segments.previous}
            />
          </>
        )}
      </section>
    </AppShell>
  );
}
