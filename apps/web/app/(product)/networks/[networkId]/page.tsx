'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { NetworkSummary, SegmentSummary, SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  Kv,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  Stat,
  StatusPill,
} from '@/components/ui';
import { IconNetworks } from '@/components/ui/icons';
import { useApi, usePagedApi } from '@/lib/use-api';

/**
 * One network: which site it belongs to, and the subnets inside it.
 *
 * The subnets are the useful part of this screen - a CIDR, its name and its gateway are what
 * someone types into a device - so they are a table, not a list of sentences.
 */
export default function NetworkDetailPage() {
  const params = useParams<{ networkId: string }>();
  const networkId = params?.networkId ?? '';

  const network = useApi<NetworkSummary>(networkId ? `/api/v1/networks/${networkId}` : null);
  const site = useApi<SiteSummary>(network.data?.siteId ? `/api/v1/sites/${network.data.siteId}` : null);
  const segments = usePagedApi<SegmentSummary>(
    networkId ? `/api/v1/network-segments?networkId=${networkId}` : null,
  );

  const record = network.data;
  const segmentRows = segments.data ?? [];

  useBreadcrumbs([
    { label: 'Networks', href: '/networks' },
    { label: record?.name ?? 'Network' },
  ]);

  return (
    <>
      <PageHeader
        title={record?.name ?? 'Network'}
        subtitle={
          record
            ? `${record.kind.toUpperCase()}${site.data ? ` · ${site.data.name}` : ''}`
            : 'Loading this network…'
        }
        actions={
          site.data ? (
            <Link className="btn" href={`/sites/${site.data.id}`}>
              Open site
            </Link>
          ) : null
        }
      />

      <ResourceAlerts resource={network} what="this network" />

      {record ? (
        <div className="stat-row">
          <Stat label="Subnets" value={segments.busy ? '…' : segmentRows.length} hint="Inside this network" />
          <Stat label="Kind" value={<Badge>{record.kind}</Badge>} hint="What sort of network it is" />
          <Stat
            label="State"
            value={<StatusPill status={record.archivedAt ? 'archived' : 'active'} />}
            hint={record.archivedAt ? 'Archived: read only' : 'Documented'}
          />
        </div>
      ) : null}

      {record ? (
        <Card>
          <CardHead title="Overview" />
          <div className="card__body">
            <Kv
              items={[
                { label: 'Network', value: record.name },
                { label: 'Kind', value: <Badge>{record.kind}</Badge> },
                {
                  label: 'Site',
                  value: site.busy ? (
                    <span className="muted">…</span>
                  ) : site.data ? (
                    <Link href={`/sites/${site.data.id}`}>{site.data.name}</Link>
                  ) : (
                    '—'
                  ),
                },
                { label: 'Description', value: record.description ?? '—' },
                { label: 'Provenance', value: <Badge>{record.provenance}</Badge> },
                { label: 'Network ID', value: <span className="mono muted">{record.id}</span> },
              ]}
            />
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHead title="Subnets" sub="The CIDR blocks inside this network, with their gateways." />
        <ResourceAlerts resource={segments} what="the subnets" />
        {segments.busy ? (
          <LoadingState label="Loading subnets" rows={2} />
        ) : segmentRows.length === 0 ? (
          <EmptyState
            icon={<IconNetworks size={18} />}
            title="No subnets in this network yet"
            action={
              <Link className="btn btn--sm btn--primary" href="/networks">
                Add a subnet
              </Link>
            }
          >
            A subnet is a CIDR block with an optional gateway and VLAN, and it is where an asset
            gets its address.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Subnet</th>
                    <th scope="col">Name</th>
                    <th scope="col">Gateway</th>
                    <th scope="col">VLAN</th>
                    <th scope="col">Addresses</th>
                  </tr>
                </thead>
                <tbody>
                  {segmentRows.map((segment) => (
                    <tr key={segment.id}>
                      <th scope="row" data-label="Subnet" className="mono">
                        {segment.cidr}
                      </th>
                      <td data-label="Name">{segment.name}</td>
                      <td data-label="Gateway" className="mono muted">
                        {segment.gateway ?? '—'}
                      </td>
                      <td data-label="VLAN" className="muted">
                        {segment.vlanNumber === null ? '—' : `${segment.vlanNumber} · ${segment.vlanName ?? ''}`}
                      </td>
                      <td data-label="Addresses">
                        <Link
                          className="btn btn--sm"
                          href={`/networks/${networkId}/segments/${segment.id}/addresses`}
                        >
                          Address plan
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={segments.page}
                atFirstPage={segments.atFirstPage}
                onNext={segments.next}
                onPrevious={segments.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
