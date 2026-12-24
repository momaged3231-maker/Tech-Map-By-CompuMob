'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NETWORK_KINDS, type NetworkKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { ArchiveButton } from '../../components/archive-button';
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

interface Vlan {
  id: string;
  siteId: string;
  vlanNumber: number;
  name: string;
}

interface Network {
  id: string;
  siteId: string | null;
  name: string;
  kind: NetworkKind;
  archivedAt: string | null;
}

interface Segment {
  id: string;
  networkId: string;
  cidr: string;
  name: string;
  gateway: string | null;
  vlanId: string | null;
}

interface Member {
  id: string;
  segmentId: string;
  interfaceId: string | null;
  assetId: string | null;
}

interface Asset {
  id: string;
  assetTag: string;
  name: string;
}

export default function NetworksPage() {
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

  const [query, setQuery] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const vlans = usePagedApi<Vlan>(siteId ? `/api/v1/vlans?siteId=${siteId}&q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}` : null);
  const networks = usePagedApi<Network>(
    siteId ? `/api/v1/networks?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );
  const assets = useEntityPicker<Asset>(siteId ? `/api/v1/assets?siteId=${siteId}` : null);

  const [networkId, setNetworkId] = useState('');
  const segments = usePagedApi<Segment>(
    networkId ? `/api/v1/network-segments?networkId=${networkId}&q=${encodeURIComponent(query)}` : null,
  );
  const [segmentId, setSegmentId] = useState('');
  const members = usePagedApi<Member>(segmentId ? `/api/v1/network-segments/${segmentId}/members` : null);

  const [vlanNumber, setVlanNumber] = useState('10');
  const [vlanName, setVlanName] = useState('');
  const [networkName, setNetworkName] = useState('');
  const [networkKind, setNetworkKind] = useState<NetworkKind>('lan');
  const [cidr, setCidr] = useState('');
  const [segmentName, setSegmentName] = useState('');
  const [gateway, setGateway] = useState('');
  const [segmentVlanId, setSegmentVlanId] = useState('');
  const [memberAssetId, setMemberAssetId] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const first = siteOptions[0];
    if (!siteId && first) setSiteId(first.id);
  }, [siteOptions, siteId]);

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
        problem.code === 'PERMISSION_DENIED' ? 'Your role cannot change networks.' : (problem.message ?? 'That did not work.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const failure = customers.error || sites.error || vlans.error || networks.error || segments.error;
  const defaultSite = siteOptions.find((site) => site.id === siteId)?.name;
  const assetLabel = (id: string) => {
    const asset = (assets.data ?? []).find((candidate) => candidate.id === id);
    return asset ? `${asset.assetTag} ${asset.name}` : id;
  };

  return (
    <main>
      <h1>Networks</h1>

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          <button
            type="button"
            onClick={() => {
              customers.reload();
              sites.reload();
              vlans.reload();
              networks.reload();
              segments.reload();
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
            setNetworkId('');
            setSegmentId('');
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
            setNetworkId('');
            setSegmentId('');
          }}
        />
      </p>

      {!siteChosen && defaultSite ? (
        <DefaultFilterNote what="VLANs and networks" filter="site" value={defaultSite} />
      ) : null}

      <h2>VLANs</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = vlanName.trim();
          if (!trimmed || !siteId) return;
          void send('/api/v1/vlans', { siteId, vlanNumber: Number(vlanNumber) || 1, name: trimmed }, () => {
            setVlanName('');
            vlans.reload();
          });
        }}
      >
        <label htmlFor="vlan-number">Number</label>{' '}
        <input id="vlan-number" value={vlanNumber} onChange={(event) => setVlanNumber(event.target.value)} style={{ width: '5rem' }} />{' '}
        <label htmlFor="vlan-name">Name</label>{' '}
        <input id="vlan-name" value={vlanName} onChange={(event) => setVlanName(event.target.value)} maxLength={200} />{' '}
        <button type="submit">Add VLAN</button>
      </form>
      {(vlans.data ?? []).length === 0 ? (
        <p>No VLANs documented on this site yet.</p>
      ) : (
        <ul>
          {(vlans.data ?? []).map((vlan) => (
            <li key={vlan.id}>
              VLAN {vlan.vlanNumber} <small>{vlan.name}</small>
            </li>
          ))}
        </ul>
      )}

      <h2>Networks</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = networkName.trim();
          if (!trimmed || !siteId) return;
          void send('/api/v1/networks', { siteId, name: trimmed, kind: networkKind }, () => {
            setNetworkName('');
            networks.reload();
          });
        }}
      >
        <label htmlFor="network-name">Name</label>{' '}
        <input id="network-name" value={networkName} onChange={(event) => setNetworkName(event.target.value)} maxLength={200} />{' '}
        <label htmlFor="network-kind">Kind</label>{' '}
        <select id="network-kind" value={networkKind} onChange={(event) => setNetworkKind(event.target.value as NetworkKind)}>
          {NETWORK_KINDS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>{' '}
        <button type="submit">Add network</button>
      </form>
      {(networks.data ?? []).length === 0 ? (
        <p>No networks on this site yet.</p>
      ) : (
        <ul>
          {(networks.data ?? []).map((network) => (
            <li key={network.id}>
              <ArchiveButton
                resource="network"
                id={network.id}
                archivedAt={network.archivedAt}
                onDone={() => networks.reload()}
                onError={setMessage}
              />{' '}
              {network.name} <small>({network.kind})</small>{' '}
              <button
                type="button"
                onClick={() => {
                  setNetworkId(network.id);
                  setSegmentId('');
                }}
              >
                Segments
              </button>
            </li>
          ))}
        </ul>
      )}

      {networkId ? (
        <section>
          <h2>Segments</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const trimmedCidr = cidr.trim();
              const trimmedName = segmentName.trim();
              if (!trimmedCidr || !trimmedName) return;
              void send(
                '/api/v1/network-segments',
                {
                  networkId,
                  cidr: trimmedCidr,
                  name: trimmedName,
                  gateway: gateway.trim() || null,
                  vlanId: segmentVlanId || null,
                },
                () => {
                  setCidr('');
                  setSegmentName('');
                  setGateway('');
                  segments.reload();
                },
              );
            }}
          >
            <label htmlFor="cidr">Subnet</label>{' '}
            <input id="cidr" value={cidr} onChange={(event) => setCidr(event.target.value)} placeholder="10.0.0.0/24" maxLength={64} />{' '}
            <label htmlFor="segment-name">Name</label>{' '}
            <input id="segment-name" value={segmentName} onChange={(event) => setSegmentName(event.target.value)} maxLength={200} />{' '}
            <label htmlFor="gateway">Gateway</label>{' '}
            <input id="gateway" value={gateway} onChange={(event) => setGateway(event.target.value)} placeholder="10.0.0.1" maxLength={64} />{' '}
            <label htmlFor="segment-vlan">VLAN</label>{' '}
            <select id="segment-vlan" value={segmentVlanId} onChange={(event) => setSegmentVlanId(event.target.value)}>
              <option value="">None</option>
              {(vlans.data ?? []).map((vlan) => (
                <option key={vlan.id} value={vlan.id}>
                  {vlan.vlanNumber} {vlan.name}
                </option>
              ))}
            </select>{' '}
            <button type="submit">Add segment</button>
          </form>

          {(segments.data ?? []).length === 0 ? (
            <p>No segments yet.</p>
          ) : (
            <ul>
              {(segments.data ?? []).map((segment) => (
                <li key={segment.id}>
                  <strong>{segment.cidr}</strong> {segment.name}
                  {segment.gateway ? <small> gateway {segment.gateway}</small> : null}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSegmentId(segment.id);
                      setMemberAssetId('');
                    }}
                  >
                    Members
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Pager
            page={members.page}
            atFirstPage={members.atFirstPage}
            onNext={members.next}
            onPrevious={members.previous}
          />
        </section>
      ) : null}

      {segmentId ? (
        <section>
          <h2>Segment members</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!memberAssetId) return;
              void send(`/api/v1/network-segments/${segmentId}/members`, { assetId: memberAssetId }, () => {
                setMemberAssetId('');
                members.reload();
              });
            }}
          >
            <label htmlFor="member-asset">Add an asset</label>{' '}
            <EntityPicker
              id="member-asset"
              label="Asset"
              source={assets}
              value={memberAssetId}
              onChange={setMemberAssetId}
              nameOf={(asset) => `${asset.assetTag} ${asset.name}`}
              emptyLabel="Choose…"
            />{' '}
            <button type="submit">Add</button>
          </form>

          {(members.data ?? []).length === 0 ? (
            <p>Nothing in this segment yet.</p>
          ) : (
            <ul>
              {(members.data ?? []).map((member) => (
                <li key={member.id}>{member.assetId ? assetLabel(member.assetId) : member.interfaceId}</li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <p>
        <Link href="/assets">Assets</Link> · <Link href="/connections">Connections</Link> · <Link href="/diagrams">Diagrams</Link>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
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
      <Pager page={vlans.page} atFirstPage={vlans.atFirstPage} onNext={vlans.next} onPrevious={vlans.previous} />
      <Pager page={networks.page} atFirstPage={networks.atFirstPage} onNext={networks.next} onPrevious={networks.previous} />
      <Pager page={segments.page} atFirstPage={segments.atFirstPage} onNext={segments.next} onPrevious={segments.previous} />
    </main>
  );
}
