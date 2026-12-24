'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type {
  AddressSummary,
  AssetSummary,
  InterfaceSummary,
  SiteSummary,
} from '@techmap/contracts';
import { AppShell } from '../../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../../components/screen-state';
import { Pager } from '../../../components/pager';
import { useApi, usePagedApi } from '../../../lib/use-api';

const day = (value: string) => new Date(value).toLocaleDateString();

/**
 * One asset: what it is, where it is, and what is plugged into it.
 *
 * The interfaces and their addresses are the reason this screen exists next to a
 * search box: an IP address on a switch port is how a technician finds the thing in a
 * rack, so the address list is one tap from the interface rather than a separate hunt.
 */
export default function AssetDetailPage() {
  const params = useParams<{ assetId: string }>();
  const assetId = params?.assetId ?? '';

  const asset = useApi<AssetSummary>(assetId ? `/api/v1/assets/${assetId}` : null);
  const site = useApi<SiteSummary>(
    asset.data?.siteId ? `/api/v1/sites/${asset.data.siteId}` : null,
  );
  const interfaces = usePagedApi<InterfaceSummary>(
    assetId ? `/api/v1/interfaces?assetId=${encodeURIComponent(assetId)}` : null,
  );

  const [interfaceId, setInterfaceId] = useState('');
  useEffect(() => {
    if (interfaceId) return;
    const first = interfaces.data?.[0];
    if (first) setInterfaceId(first.id);
  }, [interfaces.data, interfaceId]);

  const addresses = usePagedApi<AddressSummary>(
    interfaceId ? `/api/v1/addresses?interfaceId=${encodeURIComponent(interfaceId)}` : null,
  );

  const record = asset.data;
  const interfaceRows = interfaces.data ?? [];
  const addressRows = addresses.data ?? [];
  const chosen = interfaceRows.find((row) => row.id === interfaceId) ?? null;

  return (
    <AppShell>
      <p className="breadcrumb">
        <Link href="/assets">Assets</Link> / {record?.assetTag ?? 'Asset'}
      </p>

      <div className="page-head">
        <div>
          <h1>{record?.name ?? 'Asset'}</h1>
          {record ? (
            <p className="page-sub">
              {record.assetTag}
              {record.serialNumber ? ` · serial ${record.serialNumber}` : ''}
            </p>
          ) : null}
        </div>
      </div>

      <ScreenAlerts resource={asset} what="this asset" />
      {asset.busy ? <LoadingNote what="this asset" /> : null}

      {record ? (
        <section>
          <h2>Details</h2>
          <dl className="meta-grid">
            <div>
              <dt>Status</dt>
              <dd>
                <span className="badge" data-tone={record.status === 'active' ? 'success' : 'muted'}>
                  {record.status.replace(/_/g, ' ')}
                </span>
              </dd>
            </div>
            <div>
              <dt>Provenance</dt>
              <dd>{record.provenance}</dd>
            </div>
            <div>
              <dt>Serial number</dt>
              <dd>{record.serialNumber ?? '—'}</dd>
            </div>
            <div>
              <dt>Added</dt>
              <dd>{day(record.createdAt)}</dd>
            </div>
            <div>
              <dt>Asset ID</dt>
              <dd>
                <code>{record.id}</code>
              </dd>
            </div>
          </dl>
          {record.notes ? <p className="page-sub">{record.notes}</p> : null}
        </section>
      ) : null}

      <section>
        <h2>Site</h2>
        <ScreenAlerts resource={site} what="the site" />
        {site.busy ? (
          <LoadingNote what="the site" />
        ) : site.data ? (
          <p>
            <Link href={`/sites/${site.data.id}`}>{site.data.name}</Link>{' '}
            <small>Added {day(site.data.createdAt)}</small>
          </p>
        ) : record ? (
          <p className="page-sub">The site for this asset could not be read.</p>
        ) : null}
      </section>

      <section>
        <h2>Interfaces</h2>
        <ScreenAlerts resource={interfaces} what="the interfaces" />

        {interfaces.busy ? (
          <LoadingNote what="interfaces" />
        ) : interfaceRows.length === 0 ? (
          <EmptyState title="No interfaces recorded for this asset">
            <p>
              An interface is a port, a radio or a virtual link. Addresses attach to an
              interface, which is how an IP address is traced back to this asset.
            </p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
                <thead>
                  <tr>
                    <th scope="col">Interface</th>
                    <th scope="col">Kind</th>
                    <th scope="col">MAC</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {interfaceRows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">{row.name}</th>
                      <td data-label="Kind">{row.kind}</td>
                      <td data-label="MAC">{row.macAddress ?? '—'}</td>
                      <td data-label="Actions" className="row-actions">
                        <button type="button" onClick={() => setInterfaceId(row.id)}>
                          {row.id === interfaceId ? 'Showing addresses' : 'Show addresses'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={interfaces.page}
              atFirstPage={interfaces.atFirstPage}
              onNext={interfaces.next}
              onPrevious={interfaces.previous}
            />
          </>
        )}
      </section>

      <section>
        <h2>Addresses</h2>
        {interfaceRows.length === 0 ? (
          <p className="page-sub">
            Addresses belong to an interface, so this asset has none until it has an interface.
          </p>
        ) : (
          <>
            <ScreenAlerts resource={addresses} what="the addresses" />
            {addresses.busy ? (
              <LoadingNote what="addresses" />
            ) : addressRows.length === 0 ? (
              <EmptyState title="No addresses on this interface">
                <p>Pick another interface above, or add an address from the network screens.</p>
              </EmptyState>
            ) : (
              <>
                <div className="table-scroll">
                  <table className="table-cards">
                    <thead>
                      <tr>
                        <th scope="col">Address</th>
                        <th scope="col">Family</th>
                        <th scope="col">Primary</th>
                      </tr>
                    </thead>
                    <tbody>
                      {addressRows.map((row) => (
                        <tr key={row.id}>
                          <th scope="row">{row.address}</th>
                          <td data-label="Family">IPv{row.family}</td>
                          <td data-label="Primary">{row.isPrimary ? 'Yes' : 'No'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {chosen ? (
                  <p className="page-sub">On {chosen.name}.</p>
                ) : null}
              </>
            )}
          </>
        )}
      </section>
    </AppShell>
  );
}
