'use client';

import { useState } from 'react';
import { NETWORK_KINDS, type NetworkKind } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { ArchiveButton } from '@/components/archive-button';
import { Pager } from '@/components/pager';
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
import { IconNetworks, IconPlus } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/menu';

interface Asset {
  id: string;
  assetTag: string;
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

/**
 * Networks: the VLANs and subnets of a site, and what sits in each subnet.
 *
 * The screen is three levels deep - network, segment, member - and each level is a card with
 * its own table rather than a section of a single long page, so the reader can see what is
 * open and what it belongs to. The scope opens on all sites; a subnet documented on the
 * other site is not a missing subnet.
 */
export default function NetworksPage() {
  useBreadcrumbs([{ label: 'Networks' }]);

  const scope = useSiteScope({ allSites: true });
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'active' | 'all'>('active');
  const includeArchived = view === 'all';

  const vlans = usePagedApi<Vlan>(
    `/api/v1/vlans?${scope.siteQuery}q=${encodeURIComponent(query)}${includeArchived ? '&includeArchived=true' : ''}`,
  );
  const networks = usePagedApi<Network>(`/api/v1/networks?${scope.siteQuery}q=${encodeURIComponent(query)}`);
  const assets = useEntityPicker<Asset>(scope.siteId ? `/api/v1/assets?siteId=${scope.siteId}` : null);

  const [networkId, setNetworkId] = useState('');
  const segments = usePagedApi<Segment>(
    networkId ? `/api/v1/network-segments?networkId=${networkId}&q=${encodeURIComponent(query)}` : null,
  );
  const [segmentId, setSegmentId] = useState('');
  const members = usePagedApi<Member>(segmentId ? `/api/v1/network-segments/${segmentId}/members` : null);

  const [adding, setAdding] = useState<'network' | 'vlan' | null>(null);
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
          ? 'Your role cannot change networks.'
          : (problem.message ?? 'That did not work.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const networkRows = networks.data ?? [];
  const vlanRows = vlans.data ?? [];
  const segmentRows = segments.data ?? [];
  const memberRows = members.data ?? [];
  const openNetwork = networkRows.find((network) => network.id === networkId) ?? null;
  const openSegment = segmentRows.find((segment) => segment.id === segmentId) ?? null;

  const assetLabel = (id: string) => {
    const asset = (assets.data ?? []).find((candidate) => candidate.id === id);
    return asset ? `${asset.assetTag} ${asset.name}` : id;
  };

  return (
    <>
      <PageHeader
        title="Networks"
        subtitle="VLANs and subnets per site, and the assets that sit in each subnet."
        actions={
          <>
            <button
              type="button"
              className="btn"
              onClick={() => setAdding((open) => (open === 'vlan' ? null : 'vlan'))}
              disabled={!scope.siteId}
              aria-expanded={adding === 'vlan'}
            >
              <IconPlus size={15} /> VLAN
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setAdding((open) => (open === 'network' ? null : 'network'))}
              disabled={!scope.siteId}
              aria-expanded={adding === 'network'}
            >
              <IconPlus size={15} /> Network
            </button>
          </>
        }
      />

      {adding ? (
        <Card>
          <CardHead
            title={adding === 'network' ? 'Add a network' : 'Add a VLAN'}
            sub={scope.chosenSite ? `On ${scope.chosenSite.name}` : 'Choose a site first.'}
          />
          <CardBody>
            {adding === 'network' ? (
              <form
                className="form-grid"
                onSubmit={(event) => {
                  event.preventDefault();
                  const trimmed = networkName.trim();
                  if (!trimmed || !scope.siteId) return;
                  void send(
                    '/api/v1/networks',
                    { siteId: scope.siteId, name: trimmed, kind: networkKind },
                    () => {
                      setNetworkName('');
                      setAdding(null);
                      networks.reload();
                    },
                  );
                }}
              >
                <Field label="Name" htmlFor="network-name">
                  <input
                    id="network-name"
                    className="input"
                    value={networkName}
                    onChange={(event) => setNetworkName(event.target.value)}
                    maxLength={200}
                    placeholder="e.g. Management"
                    autoFocus
                  />
                </Field>
                <Field label="Kind" htmlFor="network-kind">
                  <select
                    id="network-kind"
                    className="select"
                    value={networkKind}
                    onChange={(event) => setNetworkKind(event.target.value as NetworkKind)}
                  >
                    {NETWORK_KINDS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </Field>
                <button type="submit" className="btn btn--primary" disabled={!scope.siteId}>
                  Add network
                </button>
              </form>
            ) : (
              <form
                className="form-grid"
                onSubmit={(event) => {
                  event.preventDefault();
                  const trimmed = vlanName.trim();
                  if (!trimmed || !scope.siteId) return;
                  void send(
                    '/api/v1/vlans',
                    { siteId: scope.siteId, vlanNumber: Number(vlanNumber) || 1, name: trimmed },
                    () => {
                      setVlanName('');
                      setAdding(null);
                      vlans.reload();
                    },
                  );
                }}
              >
                <Field label="Number" htmlFor="vlan-number">
                  <input
                    id="vlan-number"
                    className="input"
                    value={vlanNumber}
                    onChange={(event) => setVlanNumber(event.target.value)}
                    inputMode="numeric"
                  />
                </Field>
                <Field label="Name" htmlFor="vlan-name">
                  <input
                    id="vlan-name"
                    className="input"
                    value={vlanName}
                    onChange={(event) => setVlanName(event.target.value)}
                    maxLength={200}
                    placeholder="e.g. Cameras"
                    autoFocus
                  />
                </Field>
                <button type="submit" className="btn btn--primary" disabled={!scope.siteId}>
                  Add VLAN
                </button>
              </form>
            )}
          </CardBody>
        </Card>
      ) : null}

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <Filters
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search networks" />}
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
        ]}
        summary={
          <span className="small muted">
            {networks.busy ? 'Loading…' : `${networkRows.length} networks · ${vlanRows.length} VLANs`}
          </span>
        }
        panel={
          <>
            <SiteScopeFields scope={scope} allSites />
            <Field label="Status" htmlFor="networks-view">
              <Segmented
                label="Which networks"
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
        <CardHead
          title="Networks"
          sub={scope.chosenSite ? undefined : 'Across every site this account can see.'}
        />
        <ResourceAlerts resource={networks} what="networks" />
        {networks.busy ? (
          <LoadingState label="Loading networks" rows={3} />
        ) : networks.blocked ? null : networkRows.length === 0 ? (
          <EmptyState
            icon={<IconNetworks size={18} />}
            title={query.trim() ? 'No networks match this search' : 'No networks documented yet'}
            action={
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setAdding('network')}
                disabled={!scope.siteId}
              >
                <IconPlus size={15} /> Add the first network
              </button>
            }
          >
            {query.trim()
              ? 'Try a shorter search, or clear the site filter.'
              : 'A network groups the subnets of a site; a subnet is where an asset gets its address.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Network</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {networkRows.map((network) => (
                    <tr key={network.id}>
                      <th scope="row" data-label="Network">
                        {network.name}
                        {network.id === networkId ? (
                          <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                            open below
                          </span>
                        ) : null}
                      </th>
                      <td data-label="Kind">
                        <Badge>{network.kind}</Badge>
                      </td>
                      <td data-label="Status">
                        <StatusPill status={network.archivedAt ? 'archived' : 'active'} />
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn--sm btn--primary"
                            onClick={() => {
                              setNetworkId(network.id);
                              setSegmentId('');
                            }}
                          >
                            Segments
                          </button>
                          <RowMenu label={`More actions for network ${network.name}`}>
                            <ArchiveButton
                              resource="network"
                              id={network.id}
                              archivedAt={network.archivedAt}
                              onDone={() => networks.reload()}
                              onError={setMessage}
                            />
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
                page={networks.page}
                atFirstPage={networks.atFirstPage}
                onNext={networks.next}
                onPrevious={networks.previous}
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHead title="VLANs" sub={scope.chosenSite ? undefined : 'Across every site this account can see.'} />
        <ResourceAlerts resource={vlans} what="VLANs" />
        {vlans.busy ? (
          <LoadingState label="Loading VLANs" rows={2} />
        ) : vlanRows.length === 0 ? (
          <EmptyState title="No VLANs documented yet">
            A VLAN is the number a switch port carries; a subnet can belong to one.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Number</th>
                    <th scope="col">Name</th>
                  </tr>
                </thead>
                <tbody>
                  {vlanRows.map((vlan) => (
                    <tr key={vlan.id}>
                      <th scope="row" data-label="Number" className="mono">
                        {vlan.vlanNumber}
                      </th>
                      <td data-label="Name">{vlan.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={vlans.page}
                atFirstPage={vlans.atFirstPage}
                onNext={vlans.next}
                onPrevious={vlans.previous}
              />
            </div>
          </>
        )}
      </Card>

      {openNetwork ? (
        <Card>
          <CardHead
            title={`Subnets of ${openNetwork.name}`}
            actions={
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setNetworkId('')}>
                Close
              </button>
            }
          />
          <CardBody>
            <form
              className="form-grid"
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
              <Field label="Subnet" htmlFor="cidr">
                <input
                  id="cidr"
                  className="input mono"
                  value={cidr}
                  onChange={(event) => setCidr(event.target.value)}
                  placeholder="10.0.0.0/24"
                  maxLength={64}
                />
              </Field>
              <Field label="Name" htmlFor="segment-name">
                <input
                  id="segment-name"
                  className="input"
                  value={segmentName}
                  onChange={(event) => setSegmentName(event.target.value)}
                  maxLength={200}
                />
              </Field>
              <Field label="Gateway" htmlFor="gateway">
                <input
                  id="gateway"
                  className="input mono"
                  value={gateway}
                  onChange={(event) => setGateway(event.target.value)}
                  placeholder="10.0.0.1"
                  maxLength={64}
                />
              </Field>
              <Field label="VLAN" htmlFor="segment-vlan">
                <select
                  id="segment-vlan"
                  className="select"
                  value={segmentVlanId}
                  onChange={(event) => setSegmentVlanId(event.target.value)}
                >
                  <option value="">None</option>
                  {vlanRows.map((vlan) => (
                    <option key={vlan.id} value={vlan.id}>
                      {vlan.vlanNumber} {vlan.name}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit" className="btn btn--primary">
                Add subnet
              </button>
            </form>
          </CardBody>
          <ResourceAlerts resource={segments} what="subnets" />
          {segments.busy ? (
            <LoadingState label="Loading subnets" rows={2} />
          ) : segmentRows.length === 0 ? (
            <EmptyState title="No subnets in this network yet">
              A subnet is a CIDR block: 10.0.0.0/24, with an optional gateway and VLAN.
            </EmptyState>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Subnet</th>
                      <th scope="col">Name</th>
                      <th scope="col">Gateway</th>
                      <th scope="col" className="table__actions">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {segmentRows.map((segment) => (
                      <tr key={segment.id}>
                        <th scope="row" data-label="Subnet" className="mono">
                          {segment.cidr}
                        </th>
                        <td data-label="Name">{segment.name}</td>
                        <td data-label="Gateway" className="mono muted">
                          {segment.gateway ?? '—'}
                        </td>
                        <td data-label="Actions" className="table__actions">
                          <button
                            type="button"
                            className="btn btn--sm btn--primary"
                            onClick={() => {
                              setSegmentId(segment.id);
                              setMemberAssetId('');
                            }}
                          >
                            Members
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card__foot">
                <Pager
                  page={segments.page}
                  atFirstPage={segments.atFirstPage}
                  onNext={segments.next}
                  onPrevious={segments.previous}
                />
              </div>
            </>
          )}
        </Card>
      ) : null}

      {openSegment ? (
        <Card>
          <CardHead
            title={`Members of ${openSegment.cidr}`}
            actions={
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setSegmentId('')}>
                Close
              </button>
            }
          />
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                if (!memberAssetId) return;
                void send(`/api/v1/network-segments/${segmentId}/members`, { assetId: memberAssetId }, () => {
                  setMemberAssetId('');
                  members.reload();
                });
              }}
            >
              <Field label="Add an asset to this subnet" htmlFor="member-asset">
                <EntityPicker
                  id="member-asset"
                  label="Asset"
                  source={assets}
                  value={memberAssetId}
                  onChange={setMemberAssetId}
                  nameOf={(asset) => `${asset.assetTag} ${asset.name}`}
                  emptyLabel="Choose an asset"
                />
              </Field>
              <button type="submit" className="btn btn--primary" disabled={!memberAssetId}>
                Add to subnet
              </button>
            </form>
          </CardBody>
          {members.busy ? (
            <LoadingState label="Loading members" rows={2} />
          ) : memberRows.length === 0 ? (
            <EmptyState title="Nothing in this subnet yet">
              Add the assets that hold an address here, so the address is documented where it lives.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                  </tr>
                </thead>
                <tbody>
                  {memberRows.map((member) => (
                    <tr key={member.id}>
                      <th scope="row" data-label="Member">
                        {member.assetId ? assetLabel(member.assetId) : member.interfaceId}
                      </th>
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
