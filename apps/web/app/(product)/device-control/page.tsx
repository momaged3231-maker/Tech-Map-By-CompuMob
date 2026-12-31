'use client';

import { useEffect, useMemo, useState } from 'react';
import { useBreadcrumbs } from '@/components/app-shell';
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
  Segmented,
  Alert,
} from '@/components/ui';
import { ApiConfigError, apiFetch } from '@/lib/session-client';
import { REMOTE_CONFIG_PATH, remoteAvailable, type RemoteDesktopConfig } from '@/lib/remote-desktop';
import { readApiError, useApi } from '@/lib/use-api';
import {
  DEVICE_ORDERS_PATH,
  KNOWN_DRIVERS,
  commandSentence,
  commandTone,
  isWaiting,
  orderBody,
  orderProblem,
  routersJsonEntry,
  type CommandStatus,
  type DeviceOrderKind,
  type RouterRow,
} from '@/lib/device-control';

interface OrderRow {
  id: string;
  kind: DeviceOrderKind | 'scan' | 'report' | 'restart' | 'update';
  status: CommandStatus;
  payload: Record<string, unknown>;
  createdAt: string;
  finishedAt: string | null;
  resultMessage: string | null;
}

/**
 * Device control: changing something on a machine in a client's network from here.
 *
 * Two things this screen refuses to do, both on purpose:
 *
 *   - It never asks for a router's password. The credential lives on the connector machine,
 *     inside the client's network, and the screen shows where that entry goes instead.
 *   - It never shows a queued order as if it had happened. A change is "waiting", "running",
 *     "done" or "failed", and the last two carry the connector's own words.
 */
export default function DeviceControlPage() {
  const config = useApi<RemoteDesktopConfig>(REMOTE_CONFIG_PATH);
  const available = remoteAvailable(config.data);

  useBreadcrumbs([{ label: 'Device control' }]);

  if (config.busy && !config.data) return <LoadingState label="Checking device control…" />;

  if (!available) {
    return (
      <>
        <PageHeader title="Device control" subtitle="Change a device in a client's network from here." />
        <Card>
          <CardBody>
            <EmptyState title="Device control is switched off">
              This server has not been set up for it yet. Nothing here can be used until it is.
            </EmptyState>
          </CardBody>
        </Card>
      </>
    );
  }

  return <DeviceControl enabled />;
}

function DeviceControl({ enabled }: { enabled: boolean }) {
  const scope = useSiteScope();
  const siteId = scope.siteId;

  const routers = useApi<RouterRow[]>(
    siteId ? `/api/v1/router-management/devices?siteId=${siteId}` : null,
  );
  const orders = useApi<OrderRow[]>(siteId ? `${DEVICE_ORDERS_PATH(siteId)}?limit=10` : null);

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

  const routerOptions = routers.data ?? [];

  useEffect(() => {
    if (!deviceKey && routerOptions.length > 0) setDeviceKey(routerOptions[0]?.deviceKey ?? '');
  }, [deviceKey, routerOptions]);

  const order = useMemo(
    () => ({ kind, deviceKey, mac, name, ssid, wifiPassword, wirelessInterface }),
    [kind, deviceKey, mac, name, ssid, wifiPassword, wirelessInterface],
  );
  const problem = orderProblem(order);
  const started =
    mac.trim().length > 0 ||
    name.trim().length > 0 ||
    ssid.trim().length > 0 ||
    wifiPassword.length > 0;

  // The newest order is followed until it settles: a person who pressed the button should not
  // have to reload to find out whether the router took the change.
  const latest = sent ?? orders.data?.[0] ?? null;
  const waiting = latest ? isWaiting(latest.status) : false;

  useEffect(() => {
    if (!waiting || !siteId) return;
    const timer = setTimeout(() => {
      orders.reload();
      if (sent) setSent(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [waiting, siteId, orders, sent]);

  async function send(): Promise<void> {
    if (!siteId || problem) return;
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
      setError(
        caught instanceof ApiConfigError
          ? caught.message
          : 'The API did not answer. Try again in a moment.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Device control"
        subtitle="Rename a device on a client's router, or change a Wi-Fi network, from here."
      />

      <Filters
        panel={
          <div className="form-grid">
            <SiteScopeFields scope={scope} allSites={false} />
          </div>
        }
        active={
          scope.chosenSite
            ? [
                {
                  key: 'site',
                  label: 'Site',
                  value: scope.chosenSite.name,
                  onClear: () => scope.setSiteId(''),
                },
              ]
            : []
        }
      />

      {!siteId ? (
        <Card>
          <CardBody>
            <EmptyState title="Pick a site">
              Device control works on one site at a time, because the router belongs to a site.
            </EmptyState>
          </CardBody>
        </Card>
      ) : (
        <div className="stack">
          <Card>
            <CardHead title="Routers on this site" />
            <CardBody>
              {routers.busy && !routers.data ? (
                <LoadingState label="Reading the routers…" />
              ) : routerOptions.length === 0 ? (
                <EmptyState title="No router is set up for this site yet">
                  The connector has to know the router before it can change anything on it. Add the
                  entry below to routers.json on the connector machine, then come back.
                </EmptyState>
              ) : (
                <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Router</th>
                      <th>Driver</th>
                      <th>Can do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {routerOptions.map((router) => (
                      <tr key={router.deviceKey}>
                        <td>
                          <strong>{router.deviceKey}</strong>
                          <div className="muted">
                            {[router.vendor, router.model, router.address].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td>
                          <Badge>{router.driver}</Badge>
                        </td>
                        <td>
                          <Badge tone="muted">Rename</Badge> <Badge tone="muted">Wi-Fi</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}

              <details>
                <summary>Where the router&apos;s password goes</summary>
                <p className="muted">
                  On the connector machine, in <code>routers.json</code> next to its configuration.
                  It is never typed here and never sent through the queue, so a client&apos;s router
                  password does not live in this app or in its database.
                </p>
                <pre className="mono">
                  {routersJsonEntry(
                    routerOptions[0] ?? {
                      deviceKey: 'mikrotik-main',
                      address: '192.168.88.1',
                      vendor: 'MikroTik',
                      model: '',
                      driver: 'mikrotik-routeros',
                    },
                  )}
                </pre>
                <p className="muted">
                  Drivers in this build:{' '}
                  {KNOWN_DRIVERS.map((driver) => driver.label).join(', ')}. None of them has been
                  run against a real router yet, so treat the first change on a live site as a test.
                </p>
              </details>
            </CardBody>
          </Card>

          <Card>
            <CardHead title="Change something" />
            <CardBody>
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
                  <Field
                    label="Wireless interface"
                    htmlFor="device-wireless"
                    hint="Only needed when the router has more than one."
                  >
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
                    commandTone(latest.status) === 'bad'
                      ? 'error'
                      : commandTone(latest.status) === 'ok'
                        ? 'info'
                        : 'warning'
                  }
                  title={
                    commandTone(latest.status) === 'ok'
                      ? 'Done'
                      : commandTone(latest.status) === 'bad'
                        ? 'Not done'
                        : 'Sent'
                  }
                >
                  {commandSentence({
                    kind: latest.kind,
                    status: latest.status,
                    resultMessage: latest.resultMessage,
                  })}
                </Alert>
              ) : null}
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
