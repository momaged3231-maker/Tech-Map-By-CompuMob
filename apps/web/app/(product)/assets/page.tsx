'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ASSET_CATEGORIES,
  type AssetCategory,
  type AssetScanState,
  type AssetSpecs,
  type AssetStatus,
} from '@techmap/contracts';
import { categoryLabel } from '@/lib/asset-category';
import { presenceLabel, presenceTone, presenceWhen } from '@/lib/asset-presence';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { REMOTE_CONFIG_PATH, remoteAvailable, type RemoteDesktopConfig } from '@/lib/remote-desktop';
import { readApiError, useApi, usePagedApi } from '@/lib/use-api';
import { Pager } from '@/components/pager';
import { RowMenu } from '@/components/ui/menu';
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
import { IconAssets, IconPlus } from '@/components/ui/icons';

interface Asset {
  id: string;
  siteId: string;
  assetTag: string;
  name: string;
  status: AssetStatus;
  provenance: string;
  ipAddress: string | null;
  scan: AssetScanState;
  manufacturerId: string | null;
  modelId: string | null;
  modelText: string | null;
  modelName: string | null;
  serialNumber: string | null;
  category: AssetCategory;
  specs: AssetSpecs;
}

/**
 * Assets: the equipment itself.
 *
 * This screen owns the list and the one form that documents an asset. The interfaces and
 * the addresses on them belong to the asset's own page: they used to be entered here too,
 * in a panel opened from the row, which meant one port could be recorded from two screens.
 * The row now links to the page instead. The list opens on every site the account can see,
 * because an asset on the customer's other site is not a missing asset.
 *
 * The manufacturer and model catalogue used to live here too, as a card behind a button in the
 * filters. It is tenant settings, not inventory, and both of its lists are already editable
 * from the fields that need them in the asset form, so the card is gone rather than moved.
 */
export default function AssetsPage() {
  useBreadcrumbs([{ label: 'Assets' }]);

  const scope = useSiteScope({ allSites: true });
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'all'>('active');
  const includeArchived = view === 'all';
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | ''>('');

  const assets = usePagedApi<Asset>(
    `/api/v1/assets?${scope.siteQuery}q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}${
      categoryFilter ? `&category=${categoryFilter}` : ''
    }`,
  );

  // Remote desktop is asked about once per screen: the API owns the flag, the MeshCentral
  // address and the role check, so this only decides whether a button is drawn.
  const router = useRouter();
  const remoteConfig = useApi<RemoteDesktopConfig>(REMOTE_CONFIG_PATH);
  const remoteReady = remoteAvailable(remoteConfig.data);
  const [remoteBusy, setRemoteBusy] = useState('');

  const [message, setMessage] = useState('');

  async function openRemote(asset: Asset) {
    setRemoteBusy(asset.id);
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/remote-desktop/sessions', {
        method: 'POST',
        body: JSON.stringify({ assetId: asset.id }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(problem.message ?? 'The remote session could not be opened.');
        return;
      }
      const body = (await response.json()) as { data?: { id?: string } };
      if (body.data?.id) router.push(`/remote/${body.data.id}`);
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setRemoteBusy('');
    }
  }

  const rows = assets.data ?? [];
  const siteName = (id: string) => (scope.sites.data ?? []).find((site) => site.id === id)?.name ?? '—';

  return (
    <>
      <PageHeader
        title="Assets"
        subtitle="Every switch, router, server and patch panel, with the interfaces and addresses documented on it."
      />

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <Filters
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search assets" />}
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
          ...(categoryFilter
            ? [
                {
                  key: 'category',
                  label: 'Type',
                  value: categoryLabel(categoryFilter),
                  onClear: () => setCategoryFilter(''),
                },
              ]
            : []),
        ]}
        summary={<span className="small muted">{assets.busy ? 'Loading…' : `${rows.length} shown`}</span>}
        panel={
          <>
            <SiteScopeFields scope={scope} allSites />
            <Field label="Type" htmlFor="assets-category-filter" hint="Cameras, recorders, network gear.">
              <select
                id="assets-category-filter"
                className="select"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value as AssetCategory | '')}
              >
                <option value="">Every type</option>
                {ASSET_CATEGORIES.map((option) => (
                  <option key={option} value={option}>
                    {categoryLabel(option)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status" htmlFor="assets-view">
              <Segmented
                label="Which assets"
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
        <CardHead title="Assets" sub={scope.chosenSite ? undefined : 'Across every site this account can see.'} />
        <ResourceAlerts resource={assets} what="assets" />

        {assets.busy ? (
          <LoadingState label="Loading assets" rows={4} />
        ) : assets.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconAssets size={18} />}
            title={query.trim() ? 'No assets match this search' : 'No assets documented yet'}
            action={
              <Link className="btn btn--primary" href={scope.siteId ? `/sites/${scope.siteId}` : '/sites'}>
                <IconPlus size={15} /> Open a site to add one
              </Link>
            }
          >
            {query.trim()
              ? 'Try a shorter search, a serial number, or clear the site filter.'
              : 'An asset is a switch, a router, a server or a patch panel. Open a site to add one, or to import a list from a spreadsheet.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">IP address</th>
                    <th scope="col">Name</th>
                    <th scope="col">Type</th>
                    <th scope="col">Site</th>
                    <th scope="col">Status</th>
                    <th scope="col">Connector</th>
                    <th scope="col">Serial</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((asset) => (
                    <tr key={asset.id}>
                      <th scope="row" data-label="IP address" className="mono" dir="ltr">
                        {asset.ipAddress ?? '—'}
                      </th>
                      <td data-label="Name">
                        <Link href={`/assets/${asset.id}`}>{asset.name}</Link>
                      </td>
                      <td data-label="Type">
                        <Badge tone={asset.category === 'other' ? 'muted' : 'info'}>{categoryLabel(asset.category)}</Badge>
                      </td>
                      <td data-label="Site" className="muted">
                        {siteName(asset.siteId)}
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
                      <td data-label="Actions" className="table__actions">
                        <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <Link className="btn btn--sm btn--primary" href={`/assets/${asset.id}`}>
                            Interfaces
                          </Link>
                          {remoteReady ? (
                            <button
                              type="button"
                              className="btn btn--sm"
                              disabled={remoteBusy === asset.id}
                              onClick={() => void openRemote(asset)}
                            >
                              {remoteBusy === asset.id ? 'Opening…' : 'Remote'}
                            </button>
                          ) : null}
                          <RowMenu label={`More actions for ${asset.assetTag}`}>
                            <Link href={`/assets/${asset.id}`}>Open asset</Link>
                            <button
                              type="button"
                              className="menu__danger"
                              onClick={() =>
                                void apiFetch(`/api/v1/archive/asset/${asset.id}`, { method: 'POST' })
                                  .then(() => assets.reload())
                                  .catch(() => setMessage('The API did not answer. Try again in a moment.'))
                              }
                            >
                              Archive
                            </button>
                          </RowMenu>
                        </span>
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
    </>
  );
}
