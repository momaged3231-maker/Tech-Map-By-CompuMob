'use client';

import { useCallback, useEffect, useState } from 'react';
import { ASSET_STATUSES, INTERFACE_KINDS, type AssetStatus, type InterfaceKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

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
  const sites = useEntityPicker<Site>(customerId ? `/api/v1/sites?customerId=${customerId}` : null);
  const [siteId, setSiteId] = useState('');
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
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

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
          source={sites}
          value={siteId}
          onChange={(next) => {
            setSiteId(next);
            setAssetId('');
            setInterfaceId('');
          }}
        />
      </p>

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
        <a href="/customers">Customers</a> · <a href="/sites">Sites</a> · <a href="/locations">Locations</a> ·{' '}
        <a href="/projects">Projects</a> · <a href="/documents">Documents</a> · <a href="/diagrams">Diagrams</a> · <a href="/networks">Networks</a> · <a href="/connections">Connections</a> · <a href="/members">Members</a>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={assets.page} atFirstPage={assets.atFirstPage} onNext={assets.next} onPrevious={assets.previous} />
    </main>
  );
}
