'use client';

import { useState, type FormEvent } from 'react';
import { CONNECTION_KINDS, type ConnectionKind } from '@techmap/contracts';
import { apiFetch } from '@/lib/session-client';
import { readApiError } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { Card, CardBody, CardHead, Field } from '@/components/ui';

interface Asset {
  id: string;
  assetTag: string;
  name: string;
}

interface NetInterface {
  id: string;
  assetId: string;
  name: string;
}

/**
 * The one form that records a connection.
 *
 * A connection is two ends on the same site, so it lives on the site page: the site is fixed
 * here, which is why this form can never record a cable between two devices on different
 * sites - the mistake the tenant-wide list made possible when its site filter was empty.
 */
export function ConnectionCreate({
  siteId,
  siteName,
  onCancel,
}: {
  siteId: string;
  siteName?: string | undefined;
  onCancel: () => void;
}) {
  const assets = useEntityPicker<Asset>(siteId ? `/api/v1/assets?siteId=${siteId}` : null);
  const [endAssets, setEndAssets] = useState<[string, string]>(['', '']);
  const [endInterfaces, setEndInterfaces] = useState<[string, string]>(['', '']);
  const [interfaces, setInterfaces] = useState<Record<string, NetInterface[]>>({});
  const [kind, setKind] = useState<ConnectionKind>('physical');
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadInterfaces(assetId: string) {
    if (!assetId || interfaces[assetId]) return;
    try {
      const response = await apiFetch(`/api/v1/interfaces?assetId=${assetId}`);
      if (response.ok) {
        const body = (await response.json()) as { data: NetInterface[] };
        setInterfaces((current) => ({ ...current, [assetId]: body.data }));
      }
    } catch {
      // Leave the interface list empty; the asset end still works on its own.
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!endAssets[0] || !endAssets[1]) return;
    setMessage('');
    setSaving(true);

    const endpoints = [
      { assetId: endAssets[0], interfaceId: endInterfaces[0] || null },
      { assetId: endAssets[1], interfaceId: endInterfaces[1] || null },
    ];

    try {
      const response = await apiFetch('/api/v1/connections', {
        method: 'POST',
        body: JSON.stringify({ kind, label: label.trim() || null, endpoints }),
      });
      if (response.status === 201) {
        setEndAssets(['', '']);
        setEndInterfaces(['', '']);
        setLabel('');
        setMessage('Connection recorded.');
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot document connections.'
          : (problem.message ?? 'Could not record the connection.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Record a connection"
        sub={siteName ? `Both ends belong to the assets on ${siteName}.` : 'Both ends belong to the assets on this site.'}
        actions={
          <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
            Close
          </button>
        }
      />
      <CardBody>
        <form onSubmit={onSubmit} className="form-grid">
          {[0, 1].map((index) => (
            <Field
              key={index}
              label={`End ${index + 1}`}
              htmlFor={`end-asset-${index}`}
              hint="Pick an asset, then one of its interfaces."
            >
              <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <EntityPicker
                  id={`end-asset-${index}`}
                  label={`End ${index + 1} asset`}
                  source={assets}
                  value={endAssets[index] ?? ''}
                  onChange={(value) => {
                    setEndAssets((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
                    setEndInterfaces((current) => (index === 0 ? ['', current[1]] : [current[0], '']));
                    void loadInterfaces(value);
                  }}
                  nameOf={(asset) => `${asset.assetTag} ${asset.name}`}
                  emptyLabel="Choose an asset"
                />
                <select
                  className="select"
                  aria-label={`End ${index + 1} interface`}
                  value={endInterfaces[index]}
                  onChange={(event) => {
                    const value = event.target.value;
                    setEndInterfaces((current) => (index === 0 ? [value, current[1]] : [current[0], value]));
                  }}
                >
                  <option value="">Whole asset</option>
                  {(interfaces[endAssets[index] ?? ''] ?? []).map((iface) => (
                    <option key={iface.id} value={iface.id}>
                      {iface.name}
                    </option>
                  ))}
                </select>
              </div>
            </Field>
          ))}
          <Field label="Kind" htmlFor="connection-kind">
            <select
              id="connection-kind"
              className="select"
              value={kind}
              onChange={(event) => setKind(event.target.value as ConnectionKind)}
            >
              {CONNECTION_KINDS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Label" htmlFor="connection-label" hint="Optional: a cable number or a note.">
            <input
              id="connection-label"
              className="input"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={200}
            />
          </Field>
          <div className="row">
            <button type="submit" className="btn btn--primary" disabled={saving || !endAssets[0] || !endAssets[1]}>
              Record connection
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
