'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type {
  AddressSummary,
  AssetSummary,
  ConnectionKind,
  InterfaceSummary,
  SiteSummary,
} from '@techmap/contracts';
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
import { IconAssets } from '@/components/ui/icons';
import { AssetRecorderCard, AssetSpecsCard } from '@/components/asset-specs-card';
import { AssetCredentialsCard } from '@/components/asset-credentials-card';
import { NvrChannelGrid } from '@/components/nvr-channel-grid';
import { categoryLabel } from '@/lib/asset-category';
import { AssetHistoryCard } from '@/components/asset-history-card';
import { useApi, usePagedApi } from '@/lib/use-api';

/** One end of a connection, as the API names it back: "SW-01 Gi1/0/12". */
interface ConnectionEnd {
  id: string;
  interfaceId: string | null;
  assetId: string | null;
  assetTag?: string | null;
  assetName?: string | null;
  interfaceName?: string | null;
}

interface AssetConnection {
  id: string;
  kind: ConnectionKind;
  label: string | null;
  endpoints: ConnectionEnd[];
}

const endName = (end: ConnectionEnd): string => {
  const asset = [end.assetTag, end.assetName].filter(Boolean).join(' ');
  if (end.interfaceName && asset) return `${asset} ${end.interfaceName}`;
  if (end.interfaceName) return end.interfaceName;
  return asset || 'an end with no name recorded';
};

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * One asset: what it is, where it is, the interfaces on it, the addresses on those, and the
 * connections it takes part in. The connections are the one thing here that describes the
 * device by what it touches rather than by what it is.
 *
 * The asset is the unit a technician is sent to, so the screen leads with the tag, the site
 * and the state, then the ports. Addresses are documented, not observed: nothing here says a
 * device is online.
 */
/**
 * What the state of this asset actually means, in one line.
 *
 * It used to say "Documented, not observed" for every asset, which is a claim about where
 * the facts came from - and it was wrong for anything a scan found. The card must not
 * disagree with the provenance field on the same page.
 */
function stateHint(status: string, provenance: string): string {
  const source =
    provenance === 'observed'
      ? 'found by a scan'
      : provenance === 'simulated'
        ? 'simulated, not a real device'
        : 'documented by a person';
  const state =
    status === 'planned'
      ? 'not installed yet'
      : status === 'active'
        ? 'in service'
        : status === 'maintenance'
          ? 'under maintenance'
          : status === 'retired'
            ? 'retired'
            : status;
  return `${source}, ${state}`;
}

export default function AssetDetailPage() {
  const params = useParams<{ assetId: string }>();
  const assetId = params?.assetId ?? '';

  const asset = useApi<AssetSummary>(assetId ? `/api/v1/assets/${assetId}` : null);
  const site = useApi<SiteSummary>(asset.data?.siteId ? `/api/v1/sites/${asset.data.siteId}` : null);
  const interfaces = usePagedApi<InterfaceSummary>(
    assetId ? `/api/v1/interfaces?assetId=${assetId}` : null,
  );

  const [interfaceId, setInterfaceId] = useState('');
  // Bumped when the details are saved, so the channel grid remounts and re-reads:
  // a channel count that changed adds or removes channels behind it.
  const [specVersion, setSpecVersion] = useState(0);
  const addresses = usePagedApi<AddressSummary>(
    interfaceId ? `/api/v1/addresses?interfaceId=${interfaceId}` : null,
  );
  // What this device is plugged into. The API answers for both kinds of end: a connection
  // recorded against the device, and one recorded against a port on it.
  const connections = usePagedApi<AssetConnection>(
    assetId ? `/api/v1/connections?assetId=${assetId}` : null,
  );

  const record = asset.data;
  const interfaceRows = interfaces.data ?? [];
  const addressRows = addresses.data ?? [];
  const connectionRows = connections.data ?? [];
  const openInterface = interfaceRows.find((row) => row.id === interfaceId) ?? null;

  useBreadcrumbs([
    { label: 'Assets', href: '/assets' },
    { label: record?.assetTag ?? 'Asset' },
  ]);

  return (
    <>
      <PageHeader
        title={record?.name ?? 'Asset'}
        subtitle={
          record
            ? `${record.assetTag}${record.serialNumber ? ` · serial ${record.serialNumber}` : ''}`
            : 'Loading this asset…'
        }
        actions={
          site.data ? (
            <Link className="btn" href={`/sites/${site.data.id}`}>
              Open site
            </Link>
          ) : null
        }
      />

      <ResourceAlerts resource={asset} what="this asset" />

      {record ? (
        <div className="stat-row">
          <Stat
            label="State"
            value={<StatusPill status={record.status} />}
            hint={stateHint(record.status, record.provenance)}
          />
          <Stat label="Interfaces" value={interfaces.busy ? '…' : interfaceRows.length} hint="Ports recorded" />
          <Stat label="Site" value={site.data?.name ?? '—'} hint={site.data ? 'Where it is installed' : undefined} />
        </div>
      ) : null}

      {record ? (
        <Card>
          <CardHead title="Overview" />
          <div className="card__body">
            <Kv
              items={[
                { label: 'Asset tag', value: <span className="mono">{record.assetTag}</span> },
                { label: 'Name', value: record.name },
                { label: 'Type', value: <Badge tone={record.category === 'other' ? 'muted' : 'info'}>{categoryLabel(record.category)}</Badge> },
                { label: 'Status', value: <StatusPill status={record.status} /> },
                { label: 'Model', value: record.modelName ?? record.modelText ?? '—' },
                { label: 'Location', value: record.locationName ?? 'Not recorded' },
                { label: 'Serial number', value: <span className="mono">{record.serialNumber ?? '—'}</span> },
                { label: 'Provenance', value: <Badge>{record.provenance}</Badge> },
                { label: 'Added', value: day(record.createdAt) },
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
                { label: 'Asset ID', value: <span className="mono muted">{record.id}</span> },
              ]}
            />
            {record.notes ? <p className="page-sub" style={{ marginTop: 14 }}>{record.notes}</p> : null}
          </div>
        </Card>
      ) : null}

      {record ? (
        <AssetSpecsCard
          asset={record}
          onSaved={() => {
            asset.reload();
            setSpecVersion((version) => version + 1);
          }}
        />
      ) : null}

      {record ? <AssetCredentialsCard asset={record} /> : null}

      {assetId ? <AssetHistoryCard assetId={assetId} /> : null}

      {record?.category === 'nvr' ? <NvrChannelGrid nvr={record} refreshKey={specVersion} /> : null}

      {record?.category === 'camera' ? <AssetRecorderCard asset={record} /> : null}

      <Card>
        <CardHead title="Interfaces" sub="Every port documented on this asset, with its MAC." />
        <ResourceAlerts resource={interfaces} what="the interfaces" />
        {interfaces.busy ? (
          <LoadingState label="Loading interfaces" rows={2} />
        ) : interfaceRows.length === 0 ? (
          <EmptyState icon={<IconAssets size={18} />} title="No interfaces recorded yet">
            Interfaces are added from the assets screen, on this asset's row.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Interface</th>
                    <th scope="col">Kind</th>
                    <th scope="col">MAC</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {interfaceRows.map((iface) => (
                    <tr key={iface.id}>
                      <th scope="row" data-label="Interface">
                        {iface.name}
                      </th>
                      <td data-label="Kind">
                        <Badge>{iface.kind}</Badge>
                      </td>
                      <td data-label="MAC" className="mono muted">
                        {iface.macAddress ?? '—'}
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => setInterfaceId(iface.id === interfaceId ? '' : iface.id)}
                        >
                          {iface.id === interfaceId ? 'Hide addresses' : 'Addresses'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={interfaces.page}
                atFirstPage={interfaces.atFirstPage}
                onNext={interfaces.next}
                onPrevious={interfaces.previous}
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHead
          title="Connections"
          sub="What this device is plugged into, as somebody documented it. Not evidence that the cable is there now."
          actions={
            record?.siteId ? (
              <Link className="btn btn--sm btn--ghost" href={`/connections?siteId=${record.siteId}`}>
                All connections
              </Link>
            ) : null
          }
        />
        <ResourceAlerts resource={connections} what="the connections" />
        {connections.busy ? (
          <LoadingState label="Loading the connections" rows={2} />
        ) : connectionRows.length === 0 ? (
          <EmptyState icon={<IconAssets size={18} />} title="This device is not in a connection">
            No connection has been documented with this device at either end, and none with one of its ports.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Connection</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Other end</th>
                </tr>
              </thead>
              <tbody>
                {connectionRows.map((connection) => {
                  // The other end is the end that is not this device. It is matched on the id
                  // and on the tag, because an end recorded against a port carries the port and
                  // its asset's tag rather than the asset's id.
                  const isThisDevice = (end: ConnectionEnd) =>
                    end.assetId === assetId || (record?.assetTag != null && end.assetTag === record.assetTag);
                  const other = connection.endpoints.find((end) => !isThisDevice(end));
                  return (
                    <tr key={connection.id}>
                      <th scope="row" data-label="Connection">
                        {connection.label ?? 'Unlabelled connection'}
                      </th>
                      <td data-label="Kind" className="muted">
                        {connection.kind}
                      </td>
                      <td data-label="Other end">{other ? endName(other) : 'the other end is not recorded'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {openInterface ? (
        <Card>
          <CardHead
            title={`Addresses on ${openInterface.name}`}
            sub="What the interface is configured with. Not evidence that the device is online."
            actions={
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setInterfaceId('')}>
                Close
              </button>
            }
          />
          <ResourceAlerts resource={addresses} what="the addresses" />
          {addresses.busy ? (
            <LoadingState label="Loading addresses" rows={2} />
          ) : addressRows.length === 0 ? (
            <EmptyState title="No addresses on this interface yet">
              Add the address from the assets screen, on this interface.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Address</th>
                    <th scope="col">Family</th>
                    <th scope="col">Primary</th>
                    <th scope="col">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {addressRows.map((address) => (
                    <tr key={address.id}>
                      <th scope="row" data-label="Address" className="mono">
                        {address.address}
                      </th>
                      <td data-label="Family">IPv{address.family}</td>
                      <td data-label="Primary">
                        {address.isPrimary ? <Badge tone="info">Primary</Badge> : '—'}
                      </td>
                      <td data-label="Source" className="muted">
                        {address.provenance}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </>
  );
}
