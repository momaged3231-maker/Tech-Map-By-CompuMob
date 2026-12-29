'use client';

import { useState } from 'react';
import {
  ASSET_STATUSES,
  activeSpecFields,
  retiredSpecFields,
  type AssetCategory,
  type AssetSpecs,
  type AssetStatus,
  type AssetSummary,
} from '@techmap/contracts';
import { Badge, Card, CardHead, Field, Kv, ResourceAlerts } from '@/components/ui';
import { categoryLabel, specText } from '@/lib/asset-category';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

/**
 * The per-category fields of one asset: what a camera, a recorder or a switch is
 * made of, as recorded.
 *
 * A field nobody filled in reads "Not recorded" instead of being hidden, because on
 * an as-built the gap is the useful fact. The form is the same field list the API
 * validates, so nothing can be offered here that the API would refuse.
 *
 * The save replaces the whole set of fields, which is why the retired ones are carried
 * through: a camera that recorded a lens before that field was retired keeps the value
 * when its resolution is edited.
 */
export function AssetSpecsCard({
  asset,
  onSaved,
}: {
  asset: AssetSummary;
  onSaved: () => void;
}) {
  const category: AssetCategory = asset.category;
  const fields = activeSpecFields(category);
  const retiredKeys = retiredSpecFields(category).map((field) => field.key);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<AssetStatus>(asset.status);
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.key, String(asset.specs?.[field.key] ?? '')])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (fields.length === 0) return null;

  async function save() {
    setBusy(true);
    setError('');
    try {
      const specs: AssetSpecs = {};
      // Fields the product no longer asks for stay exactly as they were recorded.
      for (const key of retiredKeys) {
        const stored = asset.specs?.[key];
        if (stored !== undefined) specs[key] = stored;
      }
      for (const field of fields) {
        const value = (draft[field.key] ?? '').trim();
        if (value === '') continue;
        specs[field.key] = field.kind === 'number' ? Number(value) : value;
      }
      const response = await apiFetch(`/api/v1/assets/${asset.id}`, {
        method: 'PUT',
        body: JSON.stringify({ specs, status }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not save these details.');
        return;
      }
      setEditing(false);
      onSaved();
    } catch {
      setError('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title={`${categoryLabel(category)} details`}
        sub="What this device is, as recorded. Nothing here is read from the device."
        actions={
          editing ? (
            <>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn--sm btn--primary" onClick={() => void save()} disabled={busy}>
                {busy ? 'Saving…' : 'Save details'}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--sm" onClick={() => setEditing(true)}>
              Edit details
            </button>
          )
        }
      />
      <div className="card__body">
        {error ? (
          <p className="alert" role="alert">
            {error}
          </p>
        ) : null}
        {editing ? (
          <div className="form-grid">
            <Field label="Status" htmlFor="spec-status" hint="Planned until the device is actually in.">
              <select
                id="spec-status"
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
            {fields.map((field) => (
              <Field key={field.key} label={field.label} htmlFor={`spec-${field.key}`}>
                {field.kind === 'enum' ? (
                  <select
                    id={`spec-${field.key}`}
                    className="select"
                    value={draft[field.key] ?? ''}
                    onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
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
                    id={`spec-${field.key}`}
                    className="input"
                    type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
                    value={draft[field.key] ?? ''}
                    onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                    placeholder={field.unit ? `in ${field.unit}` : undefined}
                  />
                )}
              </Field>
            ))}
          </div>
        ) : (
          <Kv
            items={fields.map((field) => ({
              label: field.label,
              value:
                asset.specs?.[field.key] === undefined ? (
                  <span className="muted">Not recorded</span>
                ) : (
                  specText(asset.specs[field.key], field.unit)
                ),
            }))}
          />
        )}
        {asset.category === 'nvr' ? (
          <p className="small muted" style={{ marginTop: 12 }}>
            Changing the channel count adds channels at the end, or removes empty ones. A channel with a camera on
            it has to be cleared first.
          </p>
        ) : null}
      </div>
    </Card>
  );
}

/** The camera's side of the channel map: which recorder it feeds, and on which channel. */
export function AssetRecorderCard({ asset }: { asset: AssetSummary }) {
  const recorder = useApi<{ nvrAssetId: string; nvrName: string; channelNumber: number } | null>(
    `/api/v1/assets/${asset.id}/recorder`,
  );

  return (
    <Card>
      <CardHead title="Recorder" sub="The NVR this camera feeds, and the channel it sits on." />
      <ResourceAlerts resource={recorder} what="the recorder" />
      <div className="card__body">
        {recorder.busy ? (
          <p className="muted">Reading the recorder…</p>
        ) : recorder.data ? (
          <Kv
            items={[
              { label: 'NVR', value: <a href={`/assets/${recorder.data.nvrAssetId}`}>{recorder.data.nvrName}</a> },
              { label: 'Channel', value: <Badge tone="info">{recorder.data.channelNumber}</Badge> },
            ]}
          />
        ) : (
          <p className="muted">Not on a recorder. Assign it to a channel on the NVR&apos;s page.</p>
        )}
      </div>
    </Card>
  );
}
