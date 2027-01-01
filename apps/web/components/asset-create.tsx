'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  ASSET_CATEGORIES,
  ASSET_SPEC_FIELDS,
  ASSET_STATUSES,
  activeSpecFields,
  type AssetCategory,
  type AssetStatus,
} from '@techmap/contracts';
import { categoryLabel } from '@/lib/asset-category';
import { apiFetch } from '@/lib/session-client';
import { readApiError } from '@/lib/use-api';
import { EntityPicker, useEntityPicker } from '@/components/entity-picker';
import { Card, CardBody, CardHead, Field } from '@/components/ui';

interface Manufacturer {
  id: string;
  name: string;
}

interface DeviceModel {
  id: string;
  manufacturerId: string;
  name: string;
}

interface SiteLocation {
  id: string;
  name: string;
}

/**
 * The one form that documents an asset.
 *
 * It lives on the site it belongs to, because that is where the person is when they are
 * holding the switch: the site is fixed by the page, so the form cannot record a device on
 * the wrong site, and the tenant-wide assets list goes back to being a list.
 *
 * The manufacturer and model pickers are windows on the tenant's own catalogue, so a name
 * that is missing is added from the field that needs it rather than in a separate screen.
 */
export function AssetCreate({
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
  const [name, setName] = useState('');
  const [status, setStatus] = useState<AssetStatus>('planned');
  const [category, setCategory] = useState<AssetCategory>('other');
  // The fields of the chosen type, as typed. Blank means "not recorded", which is a real
  // state on an as-built, so nothing here is required.
  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [manufacturerId, setManufacturerId] = useState('');
  const [modelId, setModelId] = useState('');
  // The model as typed, for a device whose exact model is not in the list. Only one of the
  // two is ever set: picking clears the text, typing clears the pick.
  const [modelText, setModelText] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  // Where inside the site the device stands. Optional: a device is often documented before
  // anyone knows which room it will end up in.
  const [locationId, setLocationId] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const manufacturers = useEntityPicker<Manufacturer>('/api/v1/manufacturers');
  const locations = useEntityPicker<SiteLocation>(siteId ? `/api/v1/locations?siteId=${siteId}` : null);

  // A different manufacturer is a different model list: forget the pick that belonged to the
  // old one, so a saved asset can never carry a model from another manufacturer.
  useEffect(() => {
    setModelId('');
  }, [manufacturerId]);

  const modelPicker = useEntityPicker<DeviceModel>(
    manufacturerId ? `/api/v1/device-models?manufacturerId=${manufacturerId}` : null,
  );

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

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || !siteId) return;
    setMessage('');
    setSaving(true);
    try {
      const response = await apiFetch('/api/v1/assets', {
        method: 'POST',
        body: JSON.stringify({
          siteId,
          name: trimmed,
          status,
          category,
          specs: Object.fromEntries(
            Object.entries(specs)
              .filter(([, value]) => value.trim() !== '')
              .map(([key, value]) => [
                key,
                (ASSET_SPEC_FIELDS[category] ?? []).find((field) => field.key === key)?.kind === 'number'
                  ? Number(value)
                  : value.trim(),
              ]),
          ),
          manufacturerId: manufacturerId || null,
          modelId: modelId || null,
          modelText: modelId ? null : modelText.trim() || null,
          locationId: locationId || null,
          serialNumber: serialNumber.trim() || null,
        }),
      });
      if (response.status !== 201) {
        const problem = await readApiError(response);
        setMessage(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot add an asset.'
            : (problem.message ?? 'That did not work.'),
        );
        return;
      }
      setName('');
      setSerialNumber('');
      setLocationId('');
      setModelText('');
      setModelId('');
      setSpecs({});
      onCreated();
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Add an asset"
        sub={siteName ? `Installed at ${siteName}` : 'Installed at this site'}
        actions={
          <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
            Close
          </button>
        }
      />
      <CardBody>
        <form className="form-grid" onSubmit={onSubmit}>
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
              value={category}
              onChange={(event) => {
                setCategory(event.target.value as AssetCategory);
                setSpecs({});
              }}
            >
              {ASSET_CATEGORIES.map((option) => (
                <option key={option} value={option}>
                  {categoryLabel(option)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Location"
            htmlFor="asset-location"
            hint="A floor, a room, a rack. Leave it blank until you know."
          >
            <EntityPicker
              id="asset-location"
              label="Location"
              source={locations}
              value={locationId}
              onChange={setLocationId}
              emptyLabel="Not recorded"
            />
          </Field>
          {(activeSpecFields(category) ?? []).map((field) => (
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
                  value={specs[field.key] ?? ''}
                  onChange={(event) => setSpecs({ ...specs, [field.key]: event.target.value })}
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
                  value={specs[field.key] ?? ''}
                  onChange={(event) => setSpecs({ ...specs, [field.key]: event.target.value })}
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
            hint={manufacturerId ? 'Not in the list? Type the model and add it.' : 'Choose a manufacturer first.'}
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
            <button type="submit" className="btn btn--primary" disabled={saving || !siteId}>
              Add asset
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
