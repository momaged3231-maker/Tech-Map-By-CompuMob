'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ASSET_CATEGORIES,
  ASSET_SPEC_FIELDS,
  ASSET_STATUSES,
  INTERFACE_KINDS,
  activeSpecFields,
  type AssetCategory,
  type AssetScanState,
  type AssetSpecs,
  type AssetStatus,
  type InterfaceKind,
} from '@techmap/contracts';
import { categoryLabel } from '@/lib/asset-category';
import { presenceLabel, presenceTone, presenceWhen } from '@/lib/asset-presence';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { REMOTE_CONFIG_PATH, remoteAvailable, type RemoteDesktopConfig } from '@/lib/remote-desktop';
import { readApiError, useApi, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { Pager } from '@/components/pager';
import { RowMenu } from '@/components/ui/menu';
import { SiteScopeFields, useSiteScope } from '@/components/site-scope';
import {
  Badge,
  Card,
  CardBody,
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

interface Manufacturer {
  id: string;
  name: string;
}

interface DeviceModel {
  id: string;
  manufacturerId: string;
  name: string;
}

interface ImportProblem {
  line: number;
  field: string;
  message: string;
}

interface ImportPreviewRow {
  line: number;
  name: string;
  status: AssetStatus;
  serialNumber: string | null;
  notes: string | null;
  siteId: string | null;
  siteName: string | null;
  resolvedSiteId: string | null;
}

interface ImportPreview {
  rows: ImportPreviewRow[];
  problems: ImportProblem[];
  ignoredColumns: string[];
  totals: { rows: number; ready: number; blocked: number };
}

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

interface NetInterface {
  id: string;
  assetId: string;
  name: string;
  macAddress: string | null;
  kind: InterfaceKind;
  provenance: string;
}

interface Address {
  id: string;
  interfaceId: string;
  address: string;
  family: 4 | 6;
  isPrimary: boolean;
  provenance: string;
}

/**
 * Assets: the equipment itself, then the interfaces on it, then the addresses on those.
 *
 * Three levels, one card each, opened by the row above. The list opens on every site the
 * account can see, because an asset on the customer's other site is not a missing asset.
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
  const manufacturers = useEntityPicker<Manufacturer>('/api/v1/manufacturers');

  // Remote desktop is asked about once per screen: the API owns the flag, the MeshCentral
  // address and the role check, so this only decides whether a button is drawn.
  const router = useRouter();
  const remoteConfig = useApi<RemoteDesktopConfig>(REMOTE_CONFIG_PATH);
  const remoteReady = remoteAvailable(remoteConfig.data);
  const [remoteBusy, setRemoteBusy] = useState('');

  const [assetId, setAssetId] = useState('');
  const interfaces = usePagedApi<NetInterface>(assetId ? `/api/v1/interfaces?assetId=${assetId}` : null);
  const [interfaceId, setInterfaceId] = useState('');
  const addresses = usePagedApi<Address>(interfaceId ? `/api/v1/addresses?interfaceId=${interfaceId}` : null);

  const [adding, setAdding] = useState<'asset' | 'import' | 'catalog' | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importProblems, setImportProblems] = useState<ImportProblem[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importCsv, setImportCsv] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const [name, setName] = useState('');
  const [status, setStatus] = useState<AssetStatus>('planned');
  const [newCategory, setNewCategory] = useState<AssetCategory>('other');
  // The fields of the chosen type, as typed. Blank means "not recorded", which is a
  // real state on an as-built, so nothing here is required.
  const [newSpecs, setNewSpecs] = useState<Record<string, string>>({});
  const [manufacturerId, setManufacturerId] = useState('');
  const [modelId, setModelId] = useState('');
  // The model as typed, for a device whose exact model is not in the list. Only one of the
  // two is ever set: picking clears the text, typing clears the pick.
  const [modelText, setModelText] = useState('');
  const [serialNumber, setSerialNumber] = useState('');

  const [ifaceName, setIfaceName] = useState('');
  const [ifaceMac, setIfaceMac] = useState('');
  const [ifaceKind, setIfaceKind] = useState<InterfaceKind>('ethernet');

  const [newAddress, setNewAddress] = useState('');
  const [newManufacturer, setNewManufacturer] = useState('');
  const [newModel, setNewModel] = useState('');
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

  // A different manufacturer is a different model list: forget the pick that belonged to the old
  // one, so a saved asset can never carry a model from another manufacturer.
  useEffect(() => {
    setModelId('');
  }, [manufacturerId]);

  // The picker searches this tenant's own list for the chosen manufacturer, so a seeded model
  // and one somebody added a minute ago are the same kind of row.
  const modelPicker = useEntityPicker<DeviceModel>(
    manufacturerId ? `/api/v1/device-models?manufacturerId=${manufacturerId}` : null,
  );

  /**
   * A model the list does not have yet, added from the picker.
   *
   * Same shape as the manufacturer beside it: the list is a window on the tenant's own
   * catalogue, and no list a developer wrote can hold every camera, router and printer.
   */
  async function addModel(term: string): Promise<{ id: string; label: string } | null> {
    setMessage('');
    if (!manufacturerId) return null;
    try {
      const response = await apiFetch('/api/v1/device-models', {
        method: 'POST',
        body: JSON.stringify({ manufacturerId, name: term }),
      });
      if (response.status === 201) {
        const body = (await response.json()) as { data: DeviceModel };
        modelPicker.reload();
        setModelText('');
        return { id: body.data.id, label: body.data.name };
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot add a model.'
          : problem.code === 'MODEL_TAKEN'
            ? `"${term}" is already in the list. Search for it and pick it.`
            : (problem.message ?? 'That did not work.'),
      );
      return null;
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
      return null;
    }
  }

  /**
   * A manufacturer the list does not have yet.
   *
   * The picker is a window on this tenant's own list, not a fixed set of names, so a
   * name that is missing is added from the form it is needed on. That is the whole
   * point: no list a developer wrote can cover every camera, router and printer a
   * person actually installs.
   */
  async function addManufacturer(term: string): Promise<{ id: string; label: string } | null> {
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/manufacturers', {
        method: 'POST',
        body: JSON.stringify({ name: term }),
      });
      if (response.status === 201) {
        const body = (await response.json()) as { data: Manufacturer };
        manufacturers.reload();
        return { id: body.data.id, label: body.data.name };
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot add a manufacturer.'
          : problem.code === 'MANUFACTURER_TAKEN'
            ? `"${term}" is already in the list. Search for it and pick it.`
            : (problem.message ?? 'That did not work.'),
      );
      return null;
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
      return null;
    }
  }

  async function send(path: string, body: unknown, onDone: () => void) {
    setMessage('');
    try {
      const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
      if (response.status === 201) {
        onDone();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot change this.'
          : (problem.message ?? 'That did not work.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const rows = assets.data ?? [];
  const interfaceRows = interfaces.data ?? [];
  const addressRows = addresses.data ?? [];
  const openAsset = rows.find((asset) => asset.id === assetId) ?? null;
  const openInterface = interfaceRows.find((iface) => iface.id === interfaceId) ?? null;
  const siteName = (id: string) => (scope.sites.data ?? []).find((site) => site.id === id)?.name ?? '—';

  return (
    <>
      <PageHeader
        title="Assets"
        subtitle="Every switch, router, server and patch panel, with the interfaces and addresses documented on it."
        actions={
          <>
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
              className="btn btn--primary"
              onClick={() => setAdding((open) => (open === 'asset' ? null : 'asset'))}
              aria-expanded={adding === 'asset'}
            >
              <IconPlus size={15} /> New asset
            </button>
          </>
        }
      />

      {adding === 'asset' ? (
        <Card>
          <CardHead
            title="Add an asset"
            sub={scope.chosenSite ? `Installed at ${scope.chosenSite.name}` : 'Choose a site first.'}
          />
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = name.trim();
                if (!trimmed || !scope.siteId) return;
                void send(
                  '/api/v1/assets',
                  {
                    siteId: scope.siteId,
                    name: trimmed,
                    status,
                    category: newCategory,
                    specs: Object.fromEntries(
                      Object.entries(newSpecs)
                        .filter(([, value]) => value.trim() !== '')
                        .map(([key, value]) => [
                          key,
                          (ASSET_SPEC_FIELDS[newCategory] ?? []).find((field) => field.key === key)?.kind === 'number'
                            ? Number(value)
                            : value.trim(),
                        ]),
                    ),
                    manufacturerId: manufacturerId || null,
                    modelId: modelId || null,
                    modelText: modelId ? null : modelText.trim() || null,
                    serialNumber: serialNumber.trim() || null,
                  },
                  () => {
                    setName('');
                    setSerialNumber('');
                    setModelText('');
                    setModelId('');
                    setNewSpecs({});
                    setAdding(null);
                    assets.reload();
                  },
                );
              }}
            >
              <Field label="Name" htmlFor="asset-name">
                <input
                  id="asset-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Core switch"
                  autoFocus
                />
              </Field>
              <Field label="Type" htmlFor="asset-category" hint="Decides which fields the asset carries.">
                <select
                  id="asset-category"
                  className="select"
                  value={newCategory}
                  onChange={(event) => {
                    setNewCategory(event.target.value as AssetCategory);
                    setNewSpecs({});
                  }}
                >
                  {ASSET_CATEGORIES.map((option) => (
                    <option key={option} value={option}>
                      {categoryLabel(option)}
                    </option>
                  ))}
                </select>
              </Field>
              {(activeSpecFields(newCategory) ?? []).map((field) => (
                <Field
                  key={field.key}
                  label={field.unit ? `${field.label} (${field.unit})` : field.label}
                  htmlFor={`new-spec-${field.key}`}
                  hint="Leave it blank and it records as Not recorded."
                >
                  {field.kind === 'enum' ? (
                    <select
                      id={`new-spec-${field.key}`}
                      className="select"
                      value={newSpecs[field.key] ?? ''}
                      onChange={(event) => setNewSpecs({ ...newSpecs, [field.key]: event.target.value })}
                    >
                      <option value="">Not recorded</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`new-spec-${field.key}`}
                      className="input"
                      type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                      value={newSpecs[field.key] ?? ''}
                      onChange={(event) => setNewSpecs({ ...newSpecs, [field.key]: event.target.value })}
                    />
                  )}
                </Field>
              ))}
              <Field label="Status" htmlFor="asset-status">
                <select
                  id="asset-status"
                  className="select"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as AssetStatus)}
                >
                  {ASSET_STATUSES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Manufacturer" htmlFor="asset-manufacturer" hint="Not in the list? Type the name and add it.">
                <EntityPicker
                  id="asset-manufacturer"
                  label="Manufacturer"
                  source={manufacturers}
                  value={manufacturerId}
                  onChange={setManufacturerId}
                  emptyLabel="None"
                  onCreate={addManufacturer}
                />
              </Field>
              <Field
                label="Model"
                htmlFor="asset-model"
                hint={
                  manufacturerId
                    ? 'Not in the list? Type the model and add it.'
                    : 'Choose a manufacturer first.'
                }
              >
                <EntityPicker
                  id="asset-model"
                  label="Model"
                  source={modelPicker}
                  value={modelId}
                  onChange={(next) => {
                    setModelId(next);
                    if (next) setModelText('');
                  }}
                  emptyLabel="None"
                  onCreate={manufacturerId ? addModel : undefined}
                />
              </Field>
              <Field
                label="Model, if it is not in the list"
                htmlFor="asset-model-text"
                hint="Kept on the asset exactly as you write it. Leave empty when you picked one above."
              >
                <input
                  id="asset-model-text"
                  className="input"
                  value={modelText}
                  maxLength={120}
                  placeholder="e.g. DS-2CD2043G2-IU"
                  onChange={(event) => {
                    setModelText(event.target.value);
                    if (event.target.value.trim()) setModelId('');
                  }}
                />
              </Field>
              <Field label="Serial number" htmlFor="asset-serial" hint="Optional.">
                <input
                  id="asset-serial"
                  className="input mono"
                  value={serialNumber}
                  onChange={(event) => setSerialNumber(event.target.value)}
                  maxLength={120}
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary" disabled={!scope.siteId}>
                  Add asset
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setAdding(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {adding === 'import' ? (
        <Card>
          <CardHead
            title="Import assets from a spreadsheet"
            sub="Checked first: nothing is written until you press Import, and then every row is written or none is."
          />
          <CardBody>
            <div className="row" style={{ marginBottom: 12 }}>
              <label className="btn" style={{ cursor: 'pointer' }}>
                Choose CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    setImportPreview(null);
                    setImportProblems([]);
                    setImportMessage('');
                    if (!file) {
                      setImportFileName('');
                      setImportCsv('');
                      return;
                    }
                    setImportFileName(file.name);
                    void file.text().then(async (text) => {
                      setImportCsv(text);
                      setImportBusy(true);
                      try {
                        const response = await apiFetch('/api/v1/assets/import/preview', {
                          method: 'POST',
                          body: JSON.stringify({ csv: text }),
                        });
                        if (!response.ok) {
                          setImportMessage((await readApiError(response)).message ?? 'That file could not be read.');
                          return;
                        }
                        const body = (await response.json()) as { data: ImportPreview };
                        setImportPreview(body.data);
                        setImportProblems(body.data.problems);
                      } catch {
                        setImportMessage('The API did not answer. Try again in a moment.');
                      } finally {
                        setImportBusy(false);
                      }
                    });
                  }}
                />
              </label>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  void apiFetch('/api/v1/assets/import/template')
                    .then((response) => (response.ok ? response.json() : null))
                    .then((body: { data: { csv: string } } | null) => {
                      if (!body) return;
                      const url = URL.createObjectURL(new Blob([body.data.csv], { type: 'text/csv' }));
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = 'techmap-assets-template.csv';
                      link.click();
                      URL.revokeObjectURL(url);
                    })
                    .catch(() => setImportMessage('The template could not be downloaded.'));
                }}
              >
                Download the template
              </button>
              {importFileName ? <span className="small muted">{importFileName}</span> : null}
            </div>

            {importBusy ? <p className="small muted">Checking the file…</p> : null}
            {importMessage ? (
              <div className="alert alert--error" role="alert">
                <div className="alert__body">{importMessage}</div>
              </div>
            ) : null}

            {importPreview ? (
              <>
                <p className="small">
                  {importPreview.totals.rows} rows in {importFileName}: {importPreview.totals.ready} ready,{' '}
                  {importPreview.totals.blocked} with a problem.
                  {importPreview.ignoredColumns.length > 0
                    ? ` Columns this import does not read: ${importPreview.ignoredColumns.join(', ')}.`
                    : ''}
                </p>
                {importProblems.length > 0 ? (
                  <ul className="small" style={{ color: 'var(--danger)', margin: '8px 0 8px 18px' }}>
                    {importProblems.map((problem, index) => (
                      <li key={`${problem.line}-${problem.field}-${index}`}>
                        {problem.line === 0 ? 'File' : `Line ${problem.line}`} ({problem.field}):{' '}
                        {problem.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Line</th>
                        <th scope="col">Name</th>
                        <th scope="col">Site</th>
                        <th scope="col">Status</th>
                        <th scope="col">Serial</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.rows.map((row) => {
                        const blocked = importProblems.some((problem) => problem.line === row.line);
                        return (
                          <tr key={row.line} style={blocked ? { color: 'var(--danger)' } : undefined}>
                            <td data-label="Line" className="mono">
                              {row.line}
                            </td>
                            <td data-label="Name">{row.name || '—'}</td>
                            <td data-label="Site">{row.siteName ?? row.siteId ?? '—'}</td>
                            <td data-label="Status">
                              <StatusPill status={row.status} />
                            </td>
                            <td data-label="Serial" className="mono muted">
                              {row.serialNumber ?? '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="row" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={importProblems.length > 0 || importPreview.rows.length === 0}
                    onClick={() => {
                      setImportBusy(true);
                      setImportMessage('');
                      void apiFetch('/api/v1/assets/import', {
                        method: 'POST',
                        body: JSON.stringify({ csv: importCsv }),
                      })
                        .then(async (response) => {
                          if (!response.ok) {
                            const problem = await readApiError(response);
                            setImportMessage(problem.message ?? 'Nothing was imported.');
                            return;
                          }
                          const body = (await response.json()) as { data: { created: number } };
                          setImportPreview(null);
                          setImportCsv('');
                          setImportFileName('');
                          setAdding(null);
                          assets.reload();
                          setMessage(`${body.data.created} assets imported.`);
                        })
                        .catch(() => setImportMessage('The API did not answer. Try again in a moment.'))
                        .finally(() => setImportBusy(false));
                    }}
                  >
                    Import {importPreview.totals.ready} assets
                  </button>
                  <span className="small muted">
                    {importProblems.length > 0
                      ? 'Fix the rows above, then choose the file again.'
                      : 'Every row is written, or none is.'}
                  </span>
                </div>
              </>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {adding === 'catalog' ? (
        <Card>
          <CardHead title="Manufacturers and models" sub="What the asset pickers offer." />
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = newManufacturer.trim();
                if (!trimmed) return;
                void send('/api/v1/manufacturers', { name: trimmed }, () => {
                  setNewManufacturer('');
                  manufacturers.reload();
                });
              }}
            >
              <Field label="New manufacturer" htmlFor="manufacturer-name">
                <input
                  id="manufacturer-name"
                  className="input"
                  value={newManufacturer}
                  onChange={(event) => setNewManufacturer(event.target.value)}
                  maxLength={200}
                />
              </Field>
              <button type="submit" className="btn">
                Add manufacturer
              </button>
            </form>
            <form
              className="form-grid"
              style={{ marginTop: 12 }}
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = newModel.trim();
                if (!trimmed || !manufacturerId) return;
                void send('/api/v1/device-models', { manufacturerId, name: trimmed }, () => {
                  setNewModel('');
                  modelPicker.reload();
                });
              }}
            >
              <Field label="New model" htmlFor="model-name" hint="For the manufacturer chosen in the asset form.">
                <input
                  id="model-name"
                  className="input"
                  value={newModel}
                  onChange={(event) => setNewModel(event.target.value)}
                  maxLength={200}
                  disabled={!manufacturerId}
                />
              </Field>
              <button type="submit" className="btn" disabled={!manufacturerId}>
                Add model
              </button>
            </form>
          </CardBody>
        </Card>
      ) : null}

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
            <Field label="Catalogue" htmlFor="assets-catalog">
              <button
                id="assets-catalog"
                type="button"
                className="btn"
                onClick={() => setAdding((open) => (open === 'catalog' ? null : 'catalog'))}
              >
                Manufacturers and models
              </button>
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
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setAdding('asset')}
                disabled={!scope.siteId}
              >
                <IconPlus size={15} /> Add the first asset
              </button>
            }
          >
            {query.trim()
              ? 'Try a shorter search, a serial number, or clear the site filter.'
              : 'An asset is a switch, a router, a server or a patch panel. Import a list from a spreadsheet if you already have one.'}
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
                          <button
                            type="button"
                            className="btn btn--sm btn--primary"
                            onClick={() => {
                              setAssetId(asset.id);
                              setInterfaceId('');
                            }}
                          >
                            Interfaces
                          </button>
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

      {openAsset ? (
        <Card>
          <CardHead
            title={`Interfaces on ${openAsset.assetTag}`}
            sub={openAsset.name}
            actions={
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setAssetId('')}>
                Close
              </button>
            }
          />
          <ResourceAlerts resource={interfaces} what="interfaces" />
          {interfaces.busy ? (
            <LoadingState label="Loading interfaces" rows={2} />
          ) : interfaceRows.length === 0 ? (
            <EmptyState title="No interfaces recorded yet">
              An interface is a port: its name, its kind and its MAC address.
            </EmptyState>
          ) : (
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
                          onClick={() => {
                            setInterfaceId(iface.id);
                            setNewAddress('');
                          }}
                        >
                          Addresses
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = ifaceName.trim();
                if (!trimmed) return;
                void send(
                  '/api/v1/interfaces',
                  { assetId, name: trimmed, macAddress: ifaceMac.trim() || null, kind: ifaceKind },
                  () => {
                    setIfaceName('');
                    setIfaceMac('');
                    interfaces.reload();
                  },
                );
              }}
            >
              <Field label="New interface" htmlFor="iface-name">
                <input
                  id="iface-name"
                  className="input"
                  value={ifaceName}
                  onChange={(event) => setIfaceName(event.target.value)}
                  maxLength={80}
                  placeholder="e.g. Gi1/0/1"
                />
              </Field>
              <Field label="MAC address" htmlFor="iface-mac" hint="Optional.">
                <input
                  id="iface-mac"
                  className="input mono"
                  value={ifaceMac}
                  onChange={(event) => setIfaceMac(event.target.value)}
                  placeholder="aa:bb:cc:dd:ee:ff"
                  maxLength={17}
                />
              </Field>
              <Field label="Kind" htmlFor="iface-kind">
                <select
                  id="iface-kind"
                  className="select"
                  value={ifaceKind}
                  onChange={(event) => setIfaceKind(event.target.value as InterfaceKind)}
                >
                  {INTERFACE_KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit" className="btn btn--primary">
                Add interface
              </button>
            </form>
          </CardBody>
        </Card>
      ) : null}

      {openInterface ? (
        <Card>
          <CardHead
            title={`Addresses on ${openInterface.name}`}
            sub="What the interface is configured with. An address is not evidence that the device is online."
            actions={
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setInterfaceId('')}>
                Close
              </button>
            }
          />
          <ResourceAlerts resource={addresses} what="addresses" />
          {addresses.busy ? (
            <LoadingState label="Loading addresses" rows={2} />
          ) : addressRows.length === 0 ? (
            <EmptyState title="No addresses recorded yet">
              Add the IPv4 or IPv6 address this interface carries.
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
                      <td data-label="Primary">{address.isPrimary ? <Badge tone="info">Primary</Badge> : '—'}</td>
                      <td data-label="Source" className="muted">
                        {address.provenance}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = newAddress.trim();
                if (!trimmed) return;
                void send('/api/v1/addresses', { interfaceId, address: trimmed }, () => {
                  setNewAddress('');
                  addresses.reload();
                });
              }}
            >
              <Field label="New address" htmlFor="address">
                <input
                  id="address"
                  className="input mono"
                  value={newAddress}
                  onChange={(event) => setNewAddress(event.target.value)}
                  placeholder="10.0.0.5 or 2001:db8::5"
                  maxLength={64}
                />
              </Field>
              <button type="submit" className="btn btn--primary">
                Add address
              </button>
            </form>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
