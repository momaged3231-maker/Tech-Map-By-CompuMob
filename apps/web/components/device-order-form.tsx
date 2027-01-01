'use client';

import { useEffect, useMemo, useState } from 'react';
import { Alert, Field, Segmented } from '@/components/ui';
import { ApiConfigError, apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';
import {
  DEVICE_ORDERS_PATH,
  commandSentence,
  commandTone,
  isWaiting,
  orderBody,
  orderProblem,
  type CommandStatus,
  type DeviceOrderKind,
  type RouterRow,
} from '@/lib/device-control';

export interface OrderRow {
  id: string;
  kind: DeviceOrderKind | 'scan' | 'report' | 'restart' | 'update';
  status: CommandStatus;
  payload: Record<string, unknown>;
  createdAt: string;
  finishedAt: string | null;
  resultMessage: string | null;
}

/**
 * The device control form, on the router screen it belongs to.
 *
 * A change is sent to the connector, which talks to the router inside the client's network.
 * The screen never asks for the router's password and never shows a queued order as if it had
 * happened: an order is waiting, running, done or failed, and the last two carry the
 * connector's own words.
 */
export function DeviceOrderForm({
  siteId,
  routerOptions,
  enabled,
}: {
  siteId: string;
  routerOptions: RouterRow[];
  enabled: boolean;
}) {
  const orders = useApi<OrderRow[]>(`${DEVICE_ORDERS_PATH(siteId)}?limit=10`);

  const [kind, setKind] = useState<DeviceOrderKind>('device_rename');
  const [deviceKey, setDeviceKey] = useState('');
  const [mac, setMac] = useState('');
  const [name, setName] = useState('');
  const [ssid, setSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wirelessInterface, setWirelessInterface] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<OrderRow | null>(null);

  useEffect(() => {
    if (!deviceKey && routerOptions.length > 0) setDeviceKey(routerOptions[0]?.deviceKey ?? '');
  }, [deviceKey, routerOptions]);

  const order = useMemo(
    () => ({ kind, deviceKey, mac, name, ssid, wifiPassword, wirelessInterface }),
    [kind, deviceKey, mac, name, ssid, wifiPassword, wirelessInterface],
  );
  const problem = orderProblem(order);
  const started =
    mac.trim().length > 0 || name.trim().length > 0 || ssid.trim().length > 0 || wifiPassword.length > 0;

  // The newest order is followed until it settles: a person who pressed the button should not
  // have to reload to find out whether the router took the change.
  const latest = sent ?? orders.data?.[0] ?? null;
  const waiting = latest ? isWaiting(latest.status) : false;

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      orders.reload();
      if (sent) setSent(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [waiting, orders, sent]);

  async function send(): Promise<void> {
    if (problem) return;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(DEVICE_ORDERS_PATH(siteId), {
        method: 'POST',
        body: JSON.stringify(orderBody(order)),
      });
      if (!response.ok) {
        const refused = await readApiError(response);
        setError(refused.message ?? 'The API refused that order.');
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { data?: OrderRow };
      if (body.data) setSent(body.data);
      orders.reload();
      setName('');
      setSsid('');
      setWifiPassword('');
    } catch (caught) {
      setError(caught instanceof ApiConfigError ? caught.message : 'The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Segmented
        label="What to change"
        value={kind}
        onChange={(next) => setKind(next as DeviceOrderKind)}
        options={[
          { value: 'device_rename', label: 'Rename a device' },
          { value: 'device_wifi', label: 'Change Wi-Fi' },
        ]}
      />

      <Field label="Router" htmlFor="device-router">
        <select
          id="device-router"
          className="input"
          value={deviceKey}
          onChange={(event) => setDeviceKey(event.target.value)}
        >
          {routerOptions.length === 0 ? <option value="">No router set up</option> : null}
          {routerOptions.map((router) => (
            <option key={router.deviceKey} value={router.deviceKey}>
              {router.deviceKey}
            </option>
          ))}
        </select>
      </Field>

      {kind === 'device_rename' ? (
        <>
          <Field label="Device MAC address" htmlFor="device-mac" hint="AA:BB:CC:DD:EE:01">
            <input
              id="device-mac"
              className="input"
              value={mac}
              onChange={(event) => setMac(event.target.value)}
              placeholder="AA:BB:CC:DD:EE:01"
            />
          </Field>
          <Field label="New name" htmlFor="device-name">
            <input
              id="device-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Cashier PC"
            />
          </Field>
        </>
      ) : (
        <>
          <Field label="Network name (SSID)" htmlFor="device-ssid">
            <input
              id="device-ssid"
              className="input"
              value={ssid}
              onChange={(event) => setSsid(event.target.value)}
              placeholder="CompuMob Guest"
            />
          </Field>
          <Field
            label="New password"
            htmlFor="device-wifi-password"
            hint="At least 8 characters. Leave empty to keep the current one."
          >
            <input
              id="device-wifi-password"
              className="input"
              type="password"
              value={wifiPassword}
              onChange={(event) => setWifiPassword(event.target.value)}
            />
          </Field>
          <Field label="Wireless interface" htmlFor="device-wireless" hint="Only needed when the router has more than one.">
            <input
              id="device-wireless"
              className="input"
              value={wirelessInterface}
              onChange={(event) => setWirelessInterface(event.target.value)}
              placeholder="wlan1"
            />
          </Field>
        </>
      )}

      {problem && started ? <p className="muted">{problem}</p> : null}
      {error ? (
        <Alert tone="error" title="That did not go through">
          {error}
        </Alert>
      ) : null}

      <button
        type="button"
        className="btn btn--primary"
        onClick={() => void send()}
        disabled={busy || Boolean(problem) || !enabled}
      >
        {busy ? 'Sending…' : 'Send to the connector'}
      </button>

      {latest ? (
        <Alert
          tone={
            commandTone(latest.status) === 'bad' ? 'error' : commandTone(latest.status) === 'ok' ? 'info' : 'warning'
          }
          title={
            commandTone(latest.status) === 'ok' ? 'Done' : commandTone(latest.status) === 'bad' ? 'Not done' : 'Sent'
          }
        >
          {commandSentence({
            kind: latest.kind,
            status: latest.status,
            resultMessage: latest.resultMessage,
          })}
        </Alert>
      ) : null}
    </>
  );
}
