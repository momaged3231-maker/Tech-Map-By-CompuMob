'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { AssetSummary, CustomerSummary, NetworkSummary, SiteSummary } from '@techmap/contracts';
import { AppShell } from '../../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../../components/screen-state';
import { Pager } from '../../../components/pager';
import { useApi, usePagedApi } from '../../../lib/use-api';

const day = (value: string) => new Date(value).toLocaleDateString();

/**
 * One site: who it belongs to, what is installed there, and what networks run in it.
 *
 * This is the screen a site report is generated from, so it leads with the two lists
 * that matter on site: the assets and the networks.
 */
export default function SiteDetailPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params?.siteId ?? '';

  const site = useApi<SiteSummary>(siteId ? `/api/v1/sites/${siteId}` : null);
  const customer = useApi<CustomerSummary>(
    site.data?.customerId ? `/api/v1/customers/${site.data.customerId}` : null,
  );
  const assets = usePagedApi<AssetSummary>(siteId ? `/api/v1/assets?siteId=${siteId}` : null);
  const networks = usePagedApi<NetworkSummary>(siteId ? `/api/v1/networks?siteId=${siteId}` : null);

  const record = site.data;
  const assetRows = assets.data ?? [];
  const networkRows = networks.data ?? [];

  return (
    <AppShell>
      <p className="breadcrumb">
        <Link href="/sites">Sites</Link> / {record?.name ?? 'Site'}
      </p>

      <div className="page-head">
        <div>
          <h1>{record?.name ?? 'Site'}</h1>
          {record ? <p className="page-sub">Added {day(record.createdAt)}</p> : null}
        </div>
      </div>

      <ScreenAlerts resource={site} what="this site" />
      {site.busy ? <LoadingNote what="this site" /> : null}

      {record ? (
        <section>
          <h2>Details</h2>
          <dl className="meta-grid">
            <div>
              <dt>Status</dt>
              <dd>
                <span className="badge" data-tone={record.archivedAt ? 'muted' : 'success'}>
                  {record.archivedAt ? 'Archived' : 'Active'}
                </span>
              </dd>
            </div>
            <div>
              <dt>Added</dt>
              <dd>{day(record.createdAt)}</dd>
            </div>
            <div>
              <dt>Site ID</dt>
              <dd>
                <code>{record.id}</code>
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      <section>
        <h2>Customer</h2>
        <ScreenAlerts resource={customer} what="the customer" />
        {customer.busy ? (
          <LoadingNote what="the customer" />
        ) : customer.data ? (
          <p>
            <Link href={`/customers/${customer.data.id}`}>{customer.data.name}</Link>
          </p>
        ) : null}
      </section>

      <section>
        <h2>Assets</h2>
        <ScreenAlerts resource={assets} what="the assets" />

        {assets.busy ? (
          <LoadingNote what="assets" />
        ) : assetRows.length === 0 ? (
          <EmptyState title="No assets on this site yet">
            <p>
              An asset is a switch, a router, a server or a patch panel. Import a list of them
              from a spreadsheet on the assets screen, or add one there.
            </p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
                <thead>
                  <tr>
                    <th scope="col">Tag</th>
                    <th scope="col">Name</th>
                    <th scope="col">Status</th>
                    <th scope="col">Serial</th>
                  </tr>
                </thead>
                <tbody>
                  {assetRows.map((asset) => (
                    <tr key={asset.id}>
                      <th scope="row">
                        <Link href={`/assets/${asset.id}`}>{asset.assetTag}</Link>
                      </th>
                      <td data-label="Name">{asset.name}</td>
                      <td data-label="Status">
                        <span className="badge" data-tone="muted">
                          {asset.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td data-label="Serial">{asset.serialNumber ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={assets.page}
              atFirstPage={assets.atFirstPage}
              onNext={assets.next}
              onPrevious={assets.previous}
            />
          </>
        )}
      </section>

      <section>
        <h2>Networks</h2>
        <ScreenAlerts resource={networks} what="the networks" />

        {networks.busy ? (
          <LoadingNote what="networks" />
        ) : networkRows.length === 0 ? (
          <EmptyState title="No networks on this site yet">
            <p>A network is a LAN, a WAN, a DMZ or a management network, and it holds the segments.</p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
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
                      <th scope="row">
                        <Link href={`/networks/${network.id}`}>{network.name}</Link>
                      </th>
                      <td data-label="Kind">{network.kind}</td>
                      <td data-label="Description">{network.description ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={networks.page}
              atFirstPage={networks.atFirstPage}
              onNext={networks.next}
              onPrevious={networks.previous}
            />
          </>
        )}
      </section>
    </AppShell>
  );
}
