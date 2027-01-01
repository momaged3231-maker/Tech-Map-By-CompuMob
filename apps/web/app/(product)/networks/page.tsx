'use client';

import { useState } from 'react';
import Link from 'next/link';
import { type NetworkKind } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { usePagedApi } from '@/lib/use-api';
import { useEntityPicker } from '@/components/entity-picker';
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

  const [message, setMessage] = useState('');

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
      />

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
              <Link className="btn btn--primary" href={scope.siteId ? `/sites/${scope.siteId}` : '/sites'}>
                <IconPlus size={15} /> Open a site to add one
              </Link>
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
                            onClick={() => setSegmentId(segment.id)}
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
          </CardBody>
          {members.busy ? (
            <LoadingState label="Loading members" rows={2} />
          ) : memberRows.length === 0 ? (
            <EmptyState title="Nothing in this subnet yet">
              Add the assets that hold an address here, from the site page, so the address is documented where it
              lives.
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
