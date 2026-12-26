'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useBreadcrumbs } from '@/components/app-shell';
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  Segmented,
} from '@/components/ui';
import { IconNetworks } from '@/components/ui/icons';
import { useApi } from '@/lib/use-api';

type AddressState = 'used' | 'free' | 'conflicting' | 'reserved';

interface Claim {
  interfaceId: string;
  interfaceName: string;
  assetId: string;
  assetTag: string;
  assetName: string;
  acknowledgedAt: string | null;
}

interface Entry {
  address: string;
  state: AddressState;
  claims: Claim[];
  isGateway: boolean;
}

interface Plan {
  cidr: string;
  family: 4 | 6;
  totalAddresses: number | null;
  usableAddresses: number | null;
  counts: { used: number; conflicting: number; reserved: number; free: number | null };
  entries: Entry[];
  truncated: boolean;
  note: string | null;
  segment: { id: string; name: string; networkId: string };
}

const STATE_TONE: Record<AddressState, 'success' | 'warning' | 'danger' | 'muted'> = {
  used: 'success',
  free: 'muted',
  conflicting: 'danger',
  reserved: 'warning',
};

const STATE_LABEL: Record<AddressState, string> = {
  used: 'Used',
  free: 'Free',
  conflicting: 'Conflicting',
  reserved: 'Reserved',
};

/**
 * Every address in one subnet, and what is in the way of using it.
 *
 * The four states are the whole screen. "Used" names the interface and the asset, because an
 * address nobody can trace is not much better than a free one; "conflicting" names both, and
 * says when a person recorded the duplicate knowing about it. The note at the top is the one
 * honest caveat: an address here is what the documentation says, not a ping that answered.
 */
export default function AddressPlanPage() {
  const params = useParams<{ networkId: string; segmentId: string }>();
  const networkId = typeof params?.networkId === 'string' ? params.networkId : '';
  const segmentId = typeof params?.segmentId === 'string' ? params.segmentId : '';

  const plan = useApi<Plan>(segmentId ? `/api/v1/network-segments/${segmentId}/address-plan` : null);
  const [filter, setFilter] = useState<'taken' | 'all'>('taken');

  useBreadcrumbs([
    { label: 'Networks', href: '/networks' },
    { label: 'Network', href: `/networks/${networkId}` },
    { label: 'Address plan' },
  ]);

  const data = plan.data;
  const rows = (data?.entries ?? []).filter((entry) => (filter === 'all' ? true : entry.state !== 'free'));

  return (
    <>
      <PageHeader
        title="Address plan"
        subtitle={
          data
            ? `${data.cidr}${data.segment.name ? ` · ${data.segment.name}` : ''}. An address here means an interface is documented with it, not that anything answered.`
            : 'Every address in this subnet, marked used, free, conflicting or reserved.'
        }
        actions={
          <Link className="btn" href={`/networks/${networkId}`}>
            Back to the network
          </Link>
        }
      />

      <Card>
        <CardHead
          title={
            data
              ? `${data.counts.used} used, ${data.counts.conflicting} conflicting, ${data.counts.reserved} reserved, ${data.counts.free ?? '—'} free`
              : 'The block'
          }
          sub={
            data
              ? `${data.totalAddresses ?? '—'} addresses in the block, ${data.usableAddresses ?? '—'} of them assignable. The subnet's gateway counts as used by definition.`
              : 'Counted from the addresses recorded on interfaces in this subnet.'
          }
          actions={
            <Segmented
              label="Which addresses"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'taken', label: 'Taken' },
                { value: 'all', label: 'Every address' },
              ]}
            />
          }
        />
        <ResourceAlerts resource={plan} what="the address plan" />

        {plan.busy ? (
          <LoadingState label="Working out the address plan" rows={3} />
        ) : plan.blocked ? null : !data ? null : rows.length === 0 ? (
          <EmptyState icon={<IconNetworks size={18} />} title="Nothing recorded in this block yet">
            No interface is documented with an address in {data.cidr}. Once one is, it appears
            here with the asset that holds it.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Address</th>
                  <th scope="col">State</th>
                  <th scope="col">Used by</th>
                  <th scope="col">Interface</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <tr key={entry.address}>
                    <th scope="row" data-label="Address" className="mono">
                      {entry.address}
                      {entry.isGateway ? <span className="muted"> · gateway</span> : null}
                    </th>
                    <td data-label="State">
                      <Badge tone={STATE_TONE[entry.state]} dot>
                        {STATE_LABEL[entry.state]}
                      </Badge>
                    </td>
                    <td data-label="Used by">
                      {entry.claims.length === 0 ? (
                        <span className="muted">{entry.isGateway ? "The subnet's gateway" : '—'}</span>
                      ) : (
                        <span>
                          {entry.claims.map((claim, index) => (
                            <span key={claim.interfaceId}>
                              {index > 0 ? ' and ' : ''}
                              <Link href={`/assets/${claim.assetId}`}>
                                {claim.assetTag} {claim.assetName}
                              </Link>
                              {claim.acknowledgedAt ? (
                                <span className="small muted"> (recorded over a warning)</span>
                              ) : null}
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td data-label="Interface" className="muted">
                      {entry.claims.length === 0
                        ? '—'
                        : entry.claims.map((claim) => claim.interfaceName).join(' and ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data ? (
          <div className="card__foot small muted">
            {rows.length} shown
            {data.note ? ` · ${data.note}` : ''}
          </div>
        ) : null}
      </Card>
    </>
  );
}
