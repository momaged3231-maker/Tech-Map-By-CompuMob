'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { AssetSummary, CustomerSummary, NetworkSummary, SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { SiteTabs } from '@/components/site-tabs';
import { AssetCreate } from '@/components/asset-create';
import { AssetImport } from '@/components/asset-import';
import { ConnectionCreate } from '@/components/connection-create';
import { DocumentUpload } from '@/components/document-upload';
import { NetworkCreate } from '@/components/network-create';
import { DiagramCreate } from '@/components/diagram-create';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Kv,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
  Stat,
  StatusPill,
} from '@/components/ui';
import { IconAssets, IconNetworks } from '@/components/ui/icons';
import { useApi, usePagedApi } from '@/lib/use-api';
import { presenceLabel, presenceTone, presenceWhen } from '@/lib/asset-presence';

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * One site: who it belongs to, what is installed there, and what networks run in it.
 *
 * This is the screen a site report is generated from, so it leads with the two lists that
 * matter on site - the assets and the networks - and keeps the record's own fields in a
 * compact overview beside them.
 */
export default function SiteDetailPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params?.siteId ?? '';

  const site = useApi<SiteSummary>(siteId ? `/api/v1/sites/${siteId}` : null);
  const customer = useApi<CustomerSummary>(
    site.data?.customerId ? `/api/v1/customers/${site.data.customerId}` : null,
  );
  const [assetQuery, setAssetQuery] = useState('');
  const assets = usePagedApi<AssetSummary>(
    siteId ? `/api/v1/assets?siteId=${siteId}&q=${encodeURIComponent(assetQuery)}` : null,
  );
  const networks = usePagedApi<NetworkSummary>(siteId ? `/api/v1/networks?siteId=${siteId}` : null);

  const [adding, setAdding] = useState<
    'asset' | 'import' | 'connection' | 'document' | 'network' | 'diagram' | null
  >(null);

  const record = site.data;
  const assetRows = assets.data ?? [];
  const networkRows = networks.data ?? [];

  useBreadcrumbs([
    { label: 'Sites', href: '/sites' },
    { label: record?.name ?? 'Site' },
  ]);

  return (
    <>
      <PageHeader
        title={record?.name ?? 'Site'}
        subtitle={
          record
            ? `Site since ${day(record.createdAt)}${customer.data ? ` · ${customer.data.name}` : ''}`
            : 'Loading this site…'
        }
        actions={
          <>
            <a className="btn" href={`/sites/${siteId}/report`} target="_blank" rel="noreferrer">
              Site report
            </a>
            <a className="btn" href={`/sites/${siteId}/report.pdf`}>
              Site report (PDF)
            </a>
            <Link className="btn" href={`/sites/${siteId}/discovery`}>
              Found by a scan
            </Link>
            <Link className="btn" href={`/assets?siteId=${siteId}`}>
              Manage assets
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding((open) => (open === 'import' ? null : 'import'))}
              aria-expanded={adding === 'import'}
            >
              Import CSV
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding((open) => (open === 'connection' ? null : 'connection'))}
              aria-expanded={adding === 'connection'}
            >
              New connection
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding((open) => (open === 'document' ? null : 'document'))}
              aria-expanded={adding === 'document'}
            >
              Upload document
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding((open) => (open === 'network' ? null : 'network'))}
              aria-expanded={adding === 'network'}
            >
              Add to the network
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding((open) => (open === 'diagram' ? null : 'diagram'))}
              aria-expanded={adding === 'diagram'}
            >
              New diagram
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setAdding((open) => (open === 'asset' ? null : 'asset'))}
              aria-expanded={adding === 'asset'}
            >
              New asset
            </button>
          </>
        }
      />

      <SiteTabs siteId={siteId} active="overview" />

      {adding === 'asset' ? (
        <AssetCreate
          siteId={siteId}
          siteName={record?.name}
          onCreated={() => {
            setAdding(null);
            assets.reload();
          }}
          onCancel={() => setAdding(null)}
        />
      ) : null}

      {adding === 'import' ? (
        <AssetImport onImported={() => assets.reload()} onClose={() => setAdding(null)} />
      ) : null}

      {adding === 'connection' ? (
        <ConnectionCreate siteId={siteId} siteName={record?.name} onCancel={() => setAdding(null)} />
      ) : null}

      {adding === 'document' ? (
        <DocumentUpload siteId={siteId} siteName={record?.name} onCancel={() => setAdding(null)} />
      ) : null}

      {adding === 'network' ? (
        <NetworkCreate
          siteId={siteId}
          siteName={record?.name}
          onCreated={() => {
            networks.reload();
          }}
          onCancel={() => setAdding(null)}
        />
      ) : null}

      {adding === 'diagram' ? (
        <DiagramCreate siteId={siteId} siteName={record?.name} onCreated={() => undefined} onCancel={() => setAdding(null)} />
      ) : null}

      <ResourceAlerts resource={site} what="this site" />

      {record ? (
        <div className="stat-row">
          <Stat label="Assets" value={assets.busy ? '…' : assetRows.length} hint="Installed here" />
          <Stat label="Networks" value={networks.busy ? '…' : networkRows.length} hint="Running here" />
          <Stat
            label="Status"
            value={<StatusPill status={record.archivedAt ? 'archived' : 'active'} />}
            hint={record.archivedAt ? 'Read only until restored' : 'Live in this tenant'}
          />
        </div>
      ) : null}

      {record ? (
        <Card>
          <CardHead title="Overview" />
          <CardBody>
            <Kv
              items={[
                {
                  label: 'Customer',
                  value: customer.data ? (
                    <Link href={`/customers/${customer.data.id}`}>{customer.data.name}</Link>
                  ) : (
                    <span className="muted">—</span>
                  ),
                },
                { label: 'Added', value: day(record.createdAt) },
                { label: 'Status', value: record.archivedAt ? 'Archived' : 'Active' },
                { label: 'Site ID', value: <span className="mono muted">{record.id}</span> },
              ]}
            />
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHead
          title="Assets"
          sub="Switches, routers, servers and patch panels installed at this site."
          actions={
            <>
              <SearchInput
                inline
                value={assetQuery}
                onChange={setAssetQuery}
                placeholder="Search this site's assets"
              />
              <Link className="btn btn--sm" href={`/assets?siteId=${siteId}`}>
                Open the full list
              </Link>
            </>
          }
        />
        <ResourceAlerts resource={assets} what="the assets" />
        {assets.busy ? (
          <LoadingState label="Loading assets" rows={3} />
        ) : assetRows.length === 0 ? (
          <EmptyState
            icon={<IconAssets size={18} />}
            title={assetQuery.trim() ? 'No assets on this site match that search' : 'No assets on this site yet'}
            action={
              <button type="button" className="btn btn--sm btn--primary" onClick={() => setAdding('asset')}>
                Add the first asset
              </button>
            }
          >
            Import a list from a spreadsheet, or add them one at a time from the assets screen.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">IP address</th>
                    <th scope="col">Name</th>
                    <th scope="col">Status</th>
                    <th scope="col">Connector</th>
                    <th scope="col">Serial</th>
                  </tr>
                </thead>
                <tbody>
                  {assetRows.map((asset) => (
                    <tr key={asset.id}>
                      <th scope="row" data-label="IP address" className="mono" dir="ltr">
                        {asset.ipAddress ?? '—'}
                      </th>
                      <td data-label="Name">
                        <Link href={`/assets/${asset.id}`}>{asset.name}</Link>
                      </td>
                      <td data-label="Status">
                        <StatusPill status={asset.status} />
                      </td>
                      <td data-label="Connector">
                        <span title={presenceWhen(asset.scan)}>
                          <Badge tone={presenceTone(asset.scan)} dot>
                            {presenceLabel(asset.scan)}
                          </Badge>
                        </span>
                      </td>
                      <td data-label="Serial" className="mono muted">
                        {asset.serialNumber ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={assets.page}
                atFirstPage={assets.atFirstPage}
                onNext={assets.next}
                onPrevious={assets.previous}
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHead title="Networks" sub="A LAN, a WAN, a DMZ or a management network, and the subnets it holds." />
        <ResourceAlerts resource={networks} what="the networks" />
        {networks.busy ? (
          <LoadingState label="Loading networks" rows={2} />
        ) : networkRows.length === 0 ? (
          <EmptyState
            icon={<IconNetworks size={18} />}
            title="No networks on this site yet"
            action={
              <Link className="btn btn--sm btn--primary" href="/networks">
                Add the first network
              </Link>
            }
          >
            A network groups the subnets of the site; a subnet is where an asset gets its address.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Network</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {networkRows.map((network) => (
                    <tr key={network.id}>
                      <th scope="row" data-label="Network">
                        <Link href={`/networks/${network.id}`}>{network.name}</Link>
                      </th>
                      <td data-label="Kind">
                        <Badge>{network.kind}</Badge>
                      </td>
                      <td data-label="Description" className="muted">
                        {network.description ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={networks.page}
                atFirstPage={networks.atFirstPage}
                onNext={networks.next}
                onPrevious={networks.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
