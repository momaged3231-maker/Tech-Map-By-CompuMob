'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { AssetSummary, CustomerSummary, SiteSummary } from '@techmap/contracts';
import { AppShell } from '../../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../../components/screen-state';
import { Pager } from '../../../components/pager';
import { useApi, usePagedApi } from '../../../lib/use-api';

const day = (value: string) => new Date(value).toLocaleDateString();

/**
 * One customer: its own fields, the sites that belong to it, and the assets on each
 * of those sites.
 *
 * What this screen reads, and why it reads it that way:
 *  - the customer itself from GET /v1/customers/:customerId
 *  - its sites from GET /v1/customers/:customerId/sites, which is the endpoint that
 *    scopes sites to a customer
 *  - its assets from GET /v1/assets?siteId=..., one site at a time, because assets are
 *    stored against a site and there is no customer-level asset endpoint. The screen
 *    says so rather than pretending to a total it cannot count.
 */
export default function CustomerDetailPage() {
  const params = useParams<{ customerId: string }>();
  const customerId = params?.customerId ?? '';

  const customer = useApi<CustomerSummary>(customerId ? `/api/v1/customers/${customerId}` : null);
  const sites = usePagedApi<SiteSummary>(
    customerId ? `/api/v1/customers/${customerId}/sites` : null,
  );

  const [siteId, setSiteId] = useState('');

  // Open on the first site so the assets panel has something to show; a reader who
  // picks another site keeps that choice.
  useEffect(() => {
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

  const assets = usePagedApi<AssetSummary>(
    siteId ? `/api/v1/assets?siteId=${encodeURIComponent(siteId)}` : null,
  );

  const record = customer.data;
  const siteRows = sites.data ?? [];
  const assetRows = assets.data ?? [];
  const chosenSite = siteRows.find((site) => site.id === siteId) ?? null;

  return (
    <AppShell>
      <p className="breadcrumb">
        <Link href="/customers">Customers</Link> / {record?.name ?? 'Customer'}
      </p>

      <div className="page-head">
        <div>
          <h1>{record?.name ?? 'Customer'}</h1>
          {record ? <p className="page-sub">Added {day(record.createdAt)}</p> : null}
        </div>
      </div>

      <ScreenAlerts resource={customer} what="this customer" />

      {customer.busy ? <LoadingNote what="this customer" /> : null}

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
              <dt>Customer ID</dt>
              <dd>
                <code>{record.id}</code>
              </dd>
            </div>
          </dl>
        </section>
      ) : null}

      <section>
        <h2>Sites</h2>
        <ScreenAlerts resource={sites} what="the sites" />

        {sites.busy ? (
          <LoadingNote what="sites" />
        ) : siteRows.length === 0 ? (
          <EmptyState title="No sites for this customer yet">
            <p>
              A site is one building or one plant room. Assets, diagrams and site reports all
              belong to a site. <Link href="/sites">Add the first site</Link>.
            </p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
                <thead>
                  <tr>
                    <th scope="col">Site</th>
                    <th scope="col">Added</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {siteRows.map((site) => (
                    <tr key={site.id}>
                      <th scope="row">{site.name}</th>
                      <td data-label="Added">{day(site.createdAt)}</td>
                      <td data-label="Status">
                        <span className="badge" data-tone={site.archivedAt ? 'muted' : 'success'}>
                          {site.archivedAt ? 'Archived' : 'Active'}
                        </span>
                      </td>
                      <td data-label="Actions" className="row-actions">
                        <button type="button" onClick={() => setSiteId(site.id)}>
                          {site.id === siteId ? 'Showing assets' : 'Show assets'}
                        </button>{' '}
                        <Link href={`/sites/${site.id}`}>Open site</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={sites.page}
              atFirstPage={sites.atFirstPage}
              onNext={sites.next}
              onPrevious={sites.previous}
            />
          </>
        )}
      </section>

      <section>
        <h2>Assets</h2>

        {siteRows.length === 0 ? (
          <p className="page-sub">
            Assets are stored against a site, so this customer has none until it has a site.
          </p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="asset-site">Site</label>
              <select
                id="asset-site"
                value={siteId}
                onChange={(event) => setSiteId(event.target.value)}
              >
                {siteRows.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
            </div>

            <ScreenAlerts resource={assets} what="the assets" />

            {assets.busy ? (
              <LoadingNote what="assets" />
            ) : assetRows.length === 0 ? (
              <EmptyState title="No assets on this site yet">
                <p>
                  An asset is a switch, a router, a server or a patch panel. Import a list of
                  them from a spreadsheet, or add one from the assets screen.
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
                {chosenSite ? (
                  <p className="page-sub">
                    {assetRows.length} shown for {chosenSite.name}. Other sites on this
                    customer have their own assets.
                  </p>
                ) : null}
              </>
            )}
          </>
        )}
      </section>
    </AppShell>
  );
}
