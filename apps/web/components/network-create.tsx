'use client';

import { useState, type FormEvent } from 'react';
import { NETWORK_KINDS, type NetworkKind } from '@techmap/contracts';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { Card, CardBody, CardHead, Field, Segmented } from '@/components/ui';

interface Network {
  id: string;
  name: string;
  kind: NetworkKind;
}

interface Vlan {
  id: string;
  vlanNumber: number;
  name: string;
}

interface Segment {
  id: string;
  cidr: string;
  name: string;
}

interface Asset {
  id: string;
  assetTag: string;
  name: string;
}

type Mode = 'network' | 'vlan' | 'subnet' | 'member';

/**
 * The four things a site's network is made of, in one card.
 *
 * A network, the VLANs that label it, the subnets inside it, and the assets that sit in a
 * subnet are all facts about one site, so they are created on the site page. The tenant-wide
 * networks screen keeps the lists - what is in a subnet, which VLANs exist - and no longer
 * writes anything.
 *
 * Subnet membership is still entered by hand. It is a `segment_members` row that nothing
 * derives from an address yet, so removing the control would leave the member list with no
 * writer; deriving it is a server change with a backfill and its own decision.
 */
export function NetworkCreate({
  siteId,
  siteName,
  onCreated,
  onCancel,
}: {
  siteId: string;
  siteName?: string | undefined;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<Mode>('network');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const networks = useApi<Network[]>(siteId ? `/api/v1/networks?siteId=${siteId}` : null);
  const vlans = useApi<Vlan[]>(siteId ? `/api/v1/vlans?siteId=${siteId}` : null);
  const assets = useEntityPicker<Asset>(siteId ? `/api/v1/assets?siteId=${siteId}` : null);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<NetworkKind>('lan');
  const [vlanNumber, setVlanNumber] = useState('10');
  const [networkId, setNetworkId] = useState('');
  const [cidr, setCidr] = useState('');
  const [gateway, setGateway] = useState('');
  const [segmentVlanId, setSegmentVlanId] = useState('');
  const segments = useApi<Segment[]>(networkId ? `/api/v1/network-segments?networkId=${networkId}` : null);
  const [segmentId, setSegmentId] = useState('');
  const [memberAssetId, setMemberAssetId] = useState('');

  async function post(path: string, body: unknown, done: string) {
    setMessage('');
    setSaving(true);
    try {
      const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
      if (response.status !== 201) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED' ? 'Your role cannot change the network.' : (problem.message ?? 'That did not work.'),
        );
        return;
      }
      setMessage(done);
      onCreated();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setSaving(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'network') {
      const trimmed = name.trim();
      if (!trimmed) return;
      await post('/api/v1/networks', { siteId, name: trimmed, kind }, 'Network added.');
      setName('');
      return;
    }
    if (mode === 'vlan') {
      const trimmed = name.trim();
      if (!trimmed) return;
      await post('/api/v1/vlans', { siteId, vlanNumber: Number(vlanNumber) || 1, name: trimmed }, 'VLAN added.');
      setName('');
      return;
    }
    if (mode === 'subnet') {
      const trimmedCidr = cidr.trim();
      const trimmedName = name.trim();
      if (!networkId || !trimmedCidr || !trimmedName) return;
      await post(
        '/api/v1/network-segments',
        {
          networkId,
          cidr: trimmedCidr,
          name: trimmedName,
          gateway: gateway.trim() || null,
          vlanId: segmentVlanId || null,
        },
        'Subnet added.',
      );
      setCidr('');
      setName('');
      setGateway('');
      return;
    }
    if (!segmentId || !memberAssetId) return;
    await post(`/api/v1/network-segments/${segmentId}/members`, { assetId: memberAssetId }, 'Added to the subnet.');
    setMemberAssetId('');
  }

  return (
    <Card>
      <CardHead
        title="Add to the network"
        sub={siteName ? `Networks, VLANs and subnets on ${siteName}.` : 'Networks, VLANs and subnets on this site.'}
        actions={
          <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
            Close
          </button>
        }
      />
      <CardBody>
        <Segmented
          label="What to add"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'network', label: 'Network' },
            { value: 'vlan', label: 'VLAN' },
            { value: 'subnet', label: 'Subnet' },
            { value: 'member', label: 'Asset in a subnet' },
          ]}
        />
        <form className="form-grid" onSubmit={onSubmit} style={{ marginTop: 12 }}>
          {mode === 'network' ? (
            <>
              <Field label="Name" htmlFor="network-name">
                <input
                  id="network-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Management"
                />
              </Field>
              <Field label="Kind" htmlFor="network-kind">
                <select
                  id="network-kind"
                  className="select"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as NetworkKind)}
                >
                  {NETWORK_KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          ) : null}

          {mode === 'vlan' ? (
            <>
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
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. Cameras"
                />
              </Field>
            </>
          ) : null}

          {mode === 'subnet' ? (
            <>
              <Field label="Network" htmlFor="subnet-network" hint="A subnet sits inside one network.">
                <select
                  id="subnet-network"
                  className="select"
                  value={networkId}
                  onChange={(event) => {
                    setNetworkId(event.target.value);
                    setSegmentId('');
                  }}
                >
                  <option value="">Choose a network</option>
                  {(networks.data ?? []).map((network) => (
                    <option key={network.id} value={network.id}>
                      {network.name}
                    </option>
                  ))}
                </select>
              </Field>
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
                  value={name}
                  onChange={(event) => setName(event.target.value)}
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
                  {(vlans.data ?? []).map((vlan) => (
                    <option key={vlan.id} value={vlan.id}>
                      {vlan.vlanNumber} {vlan.name}
                    </option>
                  ))}
                </select>
              </Field>
            </>
          ) : null}

          {mode === 'member' ? (
            <>
              <Field label="Network" htmlFor="member-network">
                <select
                  id="member-network"
                  className="select"
                  value={networkId}
                  onChange={(event) => {
                    setNetworkId(event.target.value);
                    setSegmentId('');
                  }}
                >
                  <option value="">Choose a network</option>
                  {(networks.data ?? []).map((network) => (
                    <option key={network.id} value={network.id}>
                      {network.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Subnet" htmlFor="member-segment" hint="Which subnet the asset sits in.">
                <select
                  id="member-segment"
                  className="select"
                  value={segmentId}
                  onChange={(event) => setSegmentId(event.target.value)}
                  disabled={!networkId}
                >
                  <option value="">Choose a subnet</option>
                  {(segments.data ?? []).map((segment) => (
                    <option key={segment.id} value={segment.id}>
                      {segment.cidr} {segment.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Asset" htmlFor="member-asset">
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
            </>
          ) : null}

          <div className="row">
            <button
              type="submit"
              className="btn btn--primary"
              disabled={
                saving ||
                (mode === 'subnet' && !networkId) ||
                (mode === 'member' && (!segmentId || !memberAssetId))
              }
            >
              Add
            </button>
            <button type="button" className="btn btn--ghost" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
        {message ? (
          <p className="toast" role="status">
            {message}
          </p>
        ) : null}
      </CardBody>
    </Card>
  );
}
