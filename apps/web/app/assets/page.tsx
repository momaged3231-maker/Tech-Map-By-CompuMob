'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ASSET_STATUSES, INTERFACE_KINDS, type AssetStatus, type InterfaceKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';
import { DefaultFilterNote } from '../../components/screen-state';

interface Customer {
  id: string;
  name: string;
}

interface Site {
  id: string;
  customerId: string;
  name: string;
}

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
  manufacturerId: string | null;
  modelId: string | null;
  serialNumber: string | null;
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

export default function AssetsPage() {
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  // Every site the caller can see, asked for at the same time as the customer list rather
  // than after it. The customer filter is applied here, so the screen still behaves as one
  // that fetched its sites per customer - it just does not wait two round trips to do it.
  const sites = useEntityPicker<Site>('/api/v1/sites');
  const [siteId, setSiteId] = useState('');

  // The site list is unfiltered by the API (one request, in parallel with the customer list);
  // the customer still narrows it here, so a screen shows the same sites it always did.
  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  // Whether a person picked the site, as opposed to the screen opening on the first one.
  const [siteChosen, setSiteChosen] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [query, setQuery] = useState('');
  const assets = usePagedApi<Asset>(
    siteId
      ? `/api/v1/assets?siteId=${siteId}${includeArchived ? '&includeArchived=true' : ''}&q=${encodeURIComponent(query)}`
      : null,
  );
  const manufacturers = useEntityPicker<Manufacturer>('/api/v1/manufacturers');

  const [assetId, setAssetId] = useState('');
  const interfaces = usePagedApi<NetInterface>(assetId ? `/api/v1/interfaces?assetId=${assetId}` : null);
  const [interfaceId, setInterfaceId] = useState('');
  const addresses = usePagedApi<Address>(interfaceId ? `/api/v1/addresses?interfaceId=${interfaceId}` : null);

  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importProblems, setImportProblems] = useState<ImportProblem[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importCsv, setImportCsv] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const [name, setName] = useState('');
  const [status, setStatus] = useState<AssetStatus>('planned');
  const [manufacturerId, setManufacturerId] = useState('');
  const [modelId, setModelId] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [models, setModels] = useState<DeviceModel[]>([]);

  const [ifaceName, setIfaceName] = useState('');
  const [ifaceMac, setIfaceMac] = useState('');
  const [ifaceKind, setIfaceKind] = useState<InterfaceKind>('ethernet');

  const [newAddress, setNewAddress] = useState('');
  const [newManufacturer, setNewManufacturer] = useState('');
  const [newModel, setNewModel] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const first = siteOptions[0];
    if (!siteId && first) setSiteId(first.id);
  }, [siteOptions, siteId]);

  const loadModels = useCallback(async (id: string) => {
    if (!id) {
      setModels([]);
      return;
    }
    try {
      const response = await apiFetch(`/api/v1/device-models?manufacturerId=${id}`);
      if (response.ok) setModels(((await response.json()) as { data: DeviceModel[] }).data);
    } catch {
      setModels([]);
    }
  }, []);

  useEffect(() => {
    setModelId('');
    void loadModels(manufacturerId);
  }, [manufacturerId, loadModels]);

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

  const failure = customers.error || sites.error || assets.error || manufacturers.error;
  const defaultSite = siteOptions.find((site) => site.id === siteId)?.name;
  const busy = customers.busy || sites.busy || assets.busy;

  return (
    <main>
      <h1>Assets</h1>

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          <button
            type="button"
            onClick={() => {
              customers.reload();
              sites.reload();
              assets.reload();
              manufacturers.reload();
            }}
          >
            Try again
          </button>
        </p>
      ) : null}

      {message ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {message}
        </p>
      ) : null}

      <p>
        <label htmlFor="customer">Customer</label>{' '}
        <EntityPicker
          id="customer"
          label="Customer"
          source={customers}
          value={customerId}
          onChange={(next) => {
            setCustomerId(next);
            setSiteId('');
            setAssetId('');
            setInterfaceId('');
          }}
        />{' '}
        <label htmlFor="site">Site</label>{' '}
        <EntityPicker
          id="site"
          label="Site"
          source={{ ...sites, data: siteOptions }}
          value={siteId}
          onChange={(next) => {
            setSiteChosen(true);
            setSiteId(next);
            setAssetId('');
            setInterfaceId('');
          }}
        />
      </p>

      {!siteChosen && defaultSite ? (
        <DefaultFilterNote what="assets" filter="site" value={defaultSite} />
      ) : null}

      <p>
        <label>
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(event) => setIncludeArchived(event.target.checked)}
          />{' '}
          Show archived
        </label>
      </p>

      <details>
        <summary>Manufacturers and models</summary>
        <form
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
          <label htmlFor="manufacturer-name">New manufacturer</label>{' '}
          <input
            id="manufacturer-name"
            value={newManufacturer}
            onChange={(event) => setNewManufacturer(event.target.value)}
            maxLength={200}
          />{' '}
          <button type="submit">Add</button>
        </form>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = newModel.trim();
            if (!trimmed || !manufacturerId) return;
            void send('/api/v1/device-models', { manufacturerId, name: trimmed }, () => {
              setNewModel('');
              void loadModels(manufacturerId);
            });
          }}
        >
          <label htmlFor="model-name">New model for the selected manufacturer</label>{' '}
          <input id="model-name" value={newModel} onChange={(event) => setNewModel(event.target.value)} maxLength={200} />{' '}
          <button type="submit">Add</button>
        </form>
      </details>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (!trimmed || !siteId) return;
          void send(
            '/api/v1/assets',
            {
              siteId,
              name: trimmed,
              status,
              manufacturerId: manufacturerId || null,
              modelId: modelId || null,
              serialNumber: serialNumber.trim() || null,
            },
            () => {
              setName('');
              setSerialNumber('');
              assets.reload();
            },
          );
        }}
      >
        <label htmlFor="asset-name">New asset</label>{' '}
        <input id="asset-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />{' '}
        <label htmlFor="status">Status</label>{' '}
        <select id="status" value={status} onChange={(event) => setStatus(event.target.value as AssetStatus)}>
          {ASSET_STATUSES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>{' '}
        <label htmlFor="manufacturer">Manufacturer</label>{' '}
        <EntityPicker
          id="manufacturer"
          label="Manufacturer"
          source={manufacturers}
          value={manufacturerId}
          onChange={setManufacturerId}
          emptyLabel="None"
        />{' '}
        <label htmlFor="model">Model</label>{' '}
        <select id="model" value={modelId} onChange={(event) => setModelId(event.target.value)} disabled={!manufacturerId}>
          <option value="">None</option>
          {models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </select>{' '}
        <input
          aria-label="Serial number"
          value={serialNumber}
          onChange={(event) => setSerialNumber(event.target.value)}
          maxLength={120}
          placeholder="Serial number (optional)"
        />{' '}
        <button type="submit">Add</button>
      </form>

      {busy ? (
        <p>Loading…</p>
      ) : (assets.data ?? []).length === 0 ? (
        <p>No assets in this site yet.</p>
      ) : (
        <ul>
          {(assets.data ?? []).map((asset) => (
            <li key={asset.id}>
              <strong>{asset.assetTag}</strong> {asset.name}{' '}
              <small>
                ({asset.status}, {asset.provenance})
              </small>{' '}
              <button
                type="button"
                onClick={() => {
                  setAssetId(asset.id);
                  setInterfaceId('');
                }}
              >
                Interfaces
              </button>{' '}
              <button
                type="button"
                onClick={() =>
                  void apiFetch(`/api/v1/archive/asset/${asset.id}`, { method: 'POST' })
                    .then(() => assets.reload())
                    .catch(() => setMessage('The API did not answer. Try again in a moment.'))
                }
              >
                Archive
              </button>
            </li>
          ))}
        </ul>
      )}

      <section>
        <h2>Import assets from a spreadsheet</h2>
        <p>
          <small>
            The file is checked first: nothing is written until you press Import, and then every row is written or
            none is.
          </small>
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
          }}
        >
          <label htmlFor="import-file">CSV file</label>{' '}
          <input
            id="import-file"
            type="file"
            accept=".csv,text/csv"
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
          />{' '}
          <button
            type="button"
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
        </form>

        {importBusy ? <p>Checking {importFileName}…</p> : null}
        {importMessage ? (
          <p role="alert" style={{ color: '#b91c1c' }}>
            {importMessage}
          </p>
        ) : null}

        {importPreview ? (
          <>
            <p>
              {importPreview.totals.rows} rows in {importFileName}: {importPreview.totals.ready} ready,{' '}
              {importPreview.totals.blocked} with a problem.
            </p>
            {importPreview.ignoredColumns.length > 0 ? (
              <p>
                <small>Columns this import does not read: {importPreview.ignoredColumns.join(', ')}</small>
              </p>
            ) : null}
            {importProblems.length > 0 ? (
              <ul>
                {importProblems.map((problem, index) => (
                  <li key={`${problem.line}-${problem.field}-${index}`}>
                    <small>
                      {problem.line === 0 ? 'File' : `Line ${problem.line}`} ({problem.field}): {problem.message}
                    </small>
                  </li>
                ))}
              </ul>
            ) : null}
            <table>
              <thead>
                <tr>
                  <th>Line</th>
                  <th>Name</th>
                  <th>Site</th>
                  <th>Status</th>
                  <th>Serial</th>
                </tr>
              </thead>
              <tbody>
                {importPreview.rows.map((row) => {
                  const blocked = importProblems.some((problem) => problem.line === row.line);
                  return (
                    <tr key={row.line} style={blocked ? { color: '#b91c1c' } : undefined}>
                      <td>{row.line}</td>
                      <td>{row.name || '-'}</td>
                      <td>{row.siteName ?? row.siteId ?? '-'}</td>
                      <td>{row.status}</td>
                      <td>{row.serialNumber ?? '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p>
              <button
                type="button"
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
                      setImportMessage('');
                      setImportPreview(null);
                      setImportCsv('');
                      setImportFileName('');
                      assets.reload();
                      setMessage(`${body.data.created} assets imported.`);
                    })
                    .catch(() => setImportMessage('The API did not answer. Try again in a moment.'))
                    .finally(() => setImportBusy(false));
                }}
              >
                Import {importPreview.totals.ready} assets
              </button>{' '}
              {importProblems.length > 0 ? (
                <small>Fix the rows above, then choose the file again.</small>
              ) : (
                <small>Every row is written, or none is.</small>
              )}
            </p>
          </>
        ) : null}
      </section>

      {assetId ? (
        <section>
          <h2>Interfaces</h2>
          {interfaces.error ? (
            <p role="alert" style={{ color: '#b91c1c' }}>
              {interfaces.error}
            </p>
          ) : null}
          {(interfaces.data ?? []).length === 0 ? (
            <p>No interfaces recorded yet.</p>
          ) : (
            <ul>
              {(interfaces.data ?? []).map((iface) => (
                <li key={iface.id}>
                  {iface.name} <small>({iface.kind})</small>
                  {iface.macAddress ? <small> {iface.macAddress}</small> : null}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setInterfaceId(iface.id);
                      setNewAddress('');
                    }}
                  >
                    Addresses
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Pager
            page={interfaces.page}
            atFirstPage={interfaces.atFirstPage}
            onNext={interfaces.next}
            onPrevious={interfaces.previous}
          />

          <form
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
            <label htmlFor="iface-name">New interface</label>{' '}
            <input id="iface-name" value={ifaceName} onChange={(event) => setIfaceName(event.target.value)} maxLength={80} />{' '}
            <input
              aria-label="MAC address"
              value={ifaceMac}
              onChange={(event) => setIfaceMac(event.target.value)}
              placeholder="aa:bb:cc:dd:ee:ff"
              maxLength={17}
            />{' '}
            <select
              aria-label="Interface kind"
              value={ifaceKind}
              onChange={(event) => setIfaceKind(event.target.value as InterfaceKind)}
            >
              {INTERFACE_KINDS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>{' '}
            <button type="submit">Add</button>
          </form>
        </section>
      ) : null}

      {interfaceId ? (
        <section>
          <h2>Addresses</h2>
          <p>
            <small>
              An address records what the interface is configured with. It is not evidence that the device is online.
            </small>
          </p>
          {addresses.error ? (
            <p role="alert" style={{ color: '#b91c1c' }}>
              {addresses.error}
            </p>
          ) : null}
          {(addresses.data ?? []).length === 0 ? (
            <p>No addresses recorded yet.</p>
          ) : (
            <ul>
              {(addresses.data ?? []).map((address) => (
                <li key={address.id}>
                  {address.address} <small>IPv{address.family}</small>
                  {address.isPrimary ? <small> primary</small> : null}{' '}
                  <small>({address.provenance})</small>
                </li>
              ))}
            </ul>
          )}
          <Pager
            page={addresses.page}
            atFirstPage={addresses.atFirstPage}
            onNext={addresses.next}
            onPrevious={addresses.previous}
          />

          <form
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
            <label htmlFor="address">New address</label>{' '}
            <input
              id="address"
              value={newAddress}
              onChange={(event) => setNewAddress(event.target.value)}
              placeholder="10.0.0.5 or 2001:db8::5"
              maxLength={64}
            />{' '}
            <button type="submit">Add</button>
          </form>
        </section>
      ) : null}

      <p>
        <Link href="/customers">Customers</Link> · <Link href="/sites">Sites</Link> · <Link href="/locations">Locations</Link> ·{' '}
        <Link href="/projects">Projects</Link> · <Link href="/documents">Documents</Link> · <Link href="/diagrams">Diagrams</Link> · <Link href="/networks">Networks</Link> · <Link href="/connections">Connections</Link> · <Link href="/members">Members</Link>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={assets.page} atFirstPage={assets.atFirstPage} onNext={assets.next} onPrevious={assets.previous} />
    </main>
  );
}
