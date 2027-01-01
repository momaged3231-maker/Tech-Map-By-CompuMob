'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { AssetSummary, CustomerSummary, SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { ArchiveButton } from '@/components/archive-button';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  Kv,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  Stat,
  StatusPill,
} from '@/components/ui';
import { IconAssets, IconSites } from '@/components/ui/icons';
import { presenceLabel, presenceTone, presenceWhen } from '@/lib/asset-presence';
import { readApiError, useApi, usePagedApi } from '@/lib/use-api';
import { apiFetch } from '@/lib/session-client';
import { mapsHref } from '@/lib/maps';

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * One customer: its own fields, the sites that belong to it, and the assets on each of
 * those sites.
 *
 * What this screen reads, and why it reads it that way:
 *  - the customer itself from GET /v1/customers/:customerId
 *  - its sites from GET /v1/customers/:customerId/sites, which is the endpoint that scopes
 *    sites to a customer
 *  - its assets from GET /v1/assets?siteId=..., one site at a time, because assets are
 *    stored against a site and there is no customer-level asset endpoint. The screen says
 *    which site it is showing rather than pretending to a total it cannot count.
 */
export default function CustomerDetailPage() {
  const params = useParams<{ customerId: string }>();
  const customerId = params?.customerId ?? '';

  const customer = useApi<CustomerSummary>(customerId ? `/api/v1/customers/${customerId}` : null);
  const sites = usePagedApi<SiteSummary>(customerId ? `/api/v1/customers/${customerId}/sites` : null);

  const [siteId, setSiteId] = useState('');
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [saving, setSaving] = useState(false);

  // Open on the first site so the assets panel has something to show; a reader who picks
  // another site keeps that choice.
  useEffect(() => {
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

  const assets = usePagedApi<AssetSummary>(
    siteId ? `/api/v1/assets?siteId=${encodeURIComponent(siteId)}` : null,
  );

  // The form opens with what is on the record, so editing is a correction rather than retyping.
  useEffect(() => {
    if (!customer.data) return;
    setEditName(customer.data.name);
    setEditMobile(customer.data.mobile ?? '');
    setEditLocation(customer.data.locationText ?? '');
  }, [customer.data]);

  async function onSaveContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!record) return;
    setSaving(true);
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/customers/${record.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editName.trim(),
          mobile: editMobile.trim() || null,
          locationText: editLocation.trim() || null,
        }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(problem.message ?? 'That did not save.');
        return;
      }
      setEditing(false);
      setMessage('Saved.');
      customer.reload();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setSaving(false);
    }
  }

  const record = customer.data;
  const mapLink = record ? mapsHref(record) : null;
  const siteRows = sites.data ?? [];
  const assetRows = assets.data ?? [];
  const chosenSite = siteRows.find((site) => site.id === siteId) ?? null;

  useBreadcrumbs([
    { label: 'Customers', href: '/customers' },
    { label: record?.name ?? 'Customer' },
  ]);

  return (
    <>
      <PageHeader
        title={record?.name ?? 'Customer'}
        subtitle={record ? `Customer since ${day(record.createdAt)}` : 'Loading this customer…'}
        actions={
          record ? (
            <>
              <ArchiveButton
                resource="customer"
                id={record.id}
                archivedAt={record.archivedAt}
                onDone={() => {
                  setMessage(record.archivedAt ? 'Customer restored.' : 'Customer archived.');
                  customer.reload();
                  sites.reload();
                }}
                onError={setMessage}
              />
              {mapLink ? (
                <a className="btn" href={mapLink} target="_blank" rel="noreferrer">
                  Open in Google Maps
                </a>
              ) : null}
              <button type="button" className="btn" onClick={() => setEditing((open) => !open)} aria-expanded={editing}>
                {editing ? 'Close' : 'Edit details'}
              </button>
              <Link className="btn btn--primary" href={`/sites?customerId=${record.id}`}>
                Manage sites
              </Link>
            </>
          ) : null
        }
      />

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <ResourceAlerts resource={customer} what="this customer" />

      {record ? (
        <div className="stat-row">
          <Stat label="Sites" value={siteRows.length} hint="On this customer" />
          <Stat
            label="Assets here"
            value={assets.busy ? '…' : assetRows.length}
            hint={chosenSite ? `On ${chosenSite.name} only` : 'Choose a site below'}
          />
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
                { label: 'Customer', value: record.name },
                {
                  label: 'Mobile',
                  value: record.mobile ? (
                    <a href={`tel:${record.mobile.replace(/\s+/g, '')}`}>{record.mobile}</a>
                  ) : (
                    <span className="muted">Not recorded</span>
                  ),
                },
                {
                  label: 'Map link',
                  value: record.locationText ? (
                    mapLink ? (
                      <a href={mapLink} target="_blank" rel="noreferrer">
                        {record.locationText}
                      </a>
                    ) : (
                      record.locationText
                    )
                  ) : (
                    <span className="muted">Not recorded</span>
                  ),
                },
                {
                  label: 'Coordinates',
                  value:
                    record.latitude !== null && record.longitude !== null ? (
                      <span className="mono muted">
                        {record.latitude}, {record.longitude}
                      </span>
                    ) : (
                      <span className="muted">None in the link</span>
                    ),
                },
                { label: 'Added', value: day(record.createdAt) },
                { label: 'Status', value: record.archivedAt ? 'Archived' : 'Active' },
                { label: 'Customer ID', value: <span className="mono muted">{record.id}</span> },
              ]}
            />
          </CardBody>
        </Card>
      ) : null}

      {record && editing ? (
        <Card>
          <CardHead
            title="Edit details"
            sub="The name, the client's mobile, and where they are. Paste a Maps link or type the address."
          />
          <CardBody>
            <form onSubmit={onSaveContact} className="form-grid">
              <Field label="Customer name" htmlFor="edit-name">
                <input
                  id="edit-name"
                  className="input"
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  maxLength={200}
                  required
                />
              </Field>
              <Field label="Mobile" htmlFor="edit-mobile" hint="Leave it empty to clear it.">
                <input
                  id="edit-mobile"
                  className="input"
                  type="tel"
                  value={editMobile}
                  onChange={(event) => setEditMobile(event.target.value)}
                  maxLength={40}
                />
              </Field>
              <Field
                label="Map link"
                htmlFor="edit-location"
                hint="A Google Maps link or an address. Coordinates are read from the link when it carries them. This is the customer's pin on the map, not a room in one of their sites."
              >
                <input
                  id="edit-location"
                  className="input"
                  value={editLocation}
                  onChange={(event) => setEditLocation(event.target.value)}
                  maxLength={500}
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save details'}
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHead
          title="Sites"
          sub="A site is one building or plant room; assets, diagrams and reports belong to a site."
          actions={
            <Link className="btn btn--sm" href={`/sites?customerId=${customerId}`}>
              Add or rename sites
            </Link>
          }
        />
        <ResourceAlerts resource={sites} what="the sites" />
        {sites.busy ? (
          <LoadingState label="Loading sites" rows={2} />
        ) : siteRows.length === 0 ? (
          <EmptyState
            icon={<IconSites size={18} />}
            title="No sites for this customer yet"
            action={
              <Link className="btn btn--primary btn--sm" href={`/sites?customerId=${customerId}`}>
                Add the first site
              </Link>
            }
          >
            Assets, diagrams and site reports all hang off a site, so this customer stays empty
            until it has one.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Site</th>
                    <th scope="col">Added</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {siteRows.map((site) => (
                    <tr key={site.id}>
                      <th scope="row" data-label="Site">
                        <Link href={`/sites/${site.id}`}>{site.name}</Link>
                      </th>
                      <td data-label="Added" className="muted nowrap">
                        {day(site.createdAt)}
                      </td>
                      <td data-label="Status">
                        <StatusPill status={site.archivedAt ? 'archived' : 'active'} />
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => setSiteId(site.id)}
                            disabled={site.id === siteId}
                          >
                            Show assets
                          </button>
                          <Link className="btn btn--sm" href={`/sites/${site.id}`}>
                            Open
                          </Link>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={sites.page}
                atFirstPage={sites.atFirstPage}
                onNext={sites.next}
                onPrevious={sites.previous}
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHead
          title="Assets"
          actions={
            siteRows.length > 0 ? (
              <label className="row" style={{ gap: 6 }}>
                <span className="small muted">Site</span>
                <select
                  className="select"
                  aria-label="Site whose assets are shown"
                  value={siteId}
                  onChange={(event) => setSiteId(event.target.value)}
                >
                  {siteRows.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null
          }
        />
        {siteRows.length === 0 ? (
          <EmptyState icon={<IconAssets size={18} />} title="No assets to show yet">
            A customer has assets once it has a site, because every asset is installed somewhere.
          </EmptyState>
        ) : (
          <>
            <ResourceAlerts resource={assets} what="the assets" />
            {assets.busy ? (
              <LoadingState label="Loading assets" rows={2} />
            ) : assetRows.length === 0 ? (
              <EmptyState
                icon={<IconAssets size={18} />}
                title={`No assets on ${chosenSite?.name ?? 'this site'} yet`}
                action={
                  <Link className="btn btn--sm" href={`/assets?siteId=${siteId}`}>
                    Add or import assets
                  </Link>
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
          </>
        )}
      </Card>
    </>
  );
}
