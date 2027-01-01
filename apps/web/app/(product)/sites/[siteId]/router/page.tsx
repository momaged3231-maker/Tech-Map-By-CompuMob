'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useBreadcrumbs } from '@/components/app-shell';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  LoadingState,
  PageHeader,
} from '@/components/ui';
import { IconAssets } from '@/components/ui/icons';
import { DeviceOrderForm } from '@/components/device-order-form';
import { KNOWN_DRIVERS, routersJsonEntry, type RouterRow } from '@/lib/device-control';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

interface RouterDevice {
  id: string;
  siteId: string;
  deviceKey: string;
  address: string | null;
  macAddress: string | null;
  vendor: string | null;
  model: string | null;
  firmwareVersion: string | null;
  baseUrl: string | null;
  driver: string;
  capabilities: Record<string, boolean>;
  state: string;
}

interface RouterCommand {
  id: string;
  deviceKey: string;
  idempotencyKey: string;
  action: string;
  payload: Record<string, unknown>;
  status: string;
  requestedBy: string | null;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  result: Record<string, unknown> | null;
  error: string | null;
}

/** The actions the API accepts, and the capability each one needs. */
const ACTIONS: { action: string; capability: string; confirm: boolean }[] = [
  { action: 'info.get', capability: 'info_read', confirm: false },
  { action: 'reboot', capability: 'reboot', confirm: true },
  { action: 'wifi.set', capability: 'wifi_write', confirm: true },
  { action: 'wifi.get', capability: 'wifi_read', confirm: false },
];

const CONFIRM_ACTIONS = ['reboot', 'wifi.set'];

function displayName(device: RouterDevice): string {
  return [device.vendor, device.model].filter(Boolean).join(' ') || device.deviceKey;
}

/**
 * The one screen for a site's router: what the router is, what it can be asked to do, and the
 * changes queued for it.
 *
 * This is where device control lives now. The tenant-wide device control screen asked for a
 * site first and then offered the same router; here the site is already known, so the order
 * form, the router's capabilities and its command history are one page. Reboot and wifi.set
 * need an explicit confirm; the API also refuses an action the driver's capability flags do
 * not include.
 */
export default function RouterManagementPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = typeof params?.siteId === 'string' ? params.siteId : '';

  const devices = useApi<RouterDevice[]>(
    siteId ? `/api/v1/router-management/devices?siteId=${siteId}` : null,
  );
  const commands = useApi<RouterCommand[]>(
    siteId ? `/api/v1/router-management/commands?siteId=${siteId}` : null,
  );

  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useBreadcrumbs([
    { label: 'Sites', href: '/sites' },
    { label: siteId ? decodeURIComponent(siteId) : 'Site', href: `/sites/${siteId}` },
    { label: 'Router' },
  ]);

  async function runCommand(deviceId: string, action: string) {
    if (CONFIRM_ACTIONS.includes(action) && !window.confirm(`Run '${action}' on this device? It may change the device.`)) {
      return;
    }
    setBusyId(`${deviceId}:${action}`);
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/router-management/commands', {
        method: 'POST',
        body: JSON.stringify({ deviceId, action, confirm: true }),
      });
      if (response.ok) {
        await commands.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(problem.message ?? 'That did not work. Try again.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setBusyId(null);
    }
  }

  const rows = devices.data ?? [];
  const routerOptions: RouterRow[] = rows.map((device) => ({
    deviceKey: device.deviceKey,
    address: device.address,
    vendor: device.vendor,
    model: device.model,
    driver: device.driver,
    baseUrl: device.baseUrl,
  }));

  return (
    <>
      <PageHeader
        title="Router"
        subtitle="Router devices registered on this site, with the actions their driver supports. Reboot and WiFi changes need a confirm; the API refuses any action the driver's capability flags do not include."
        actions={
          <>
            <Link className="btn" href={`/sites/${siteId}`}>
              Open the site
            </Link>
          </>
        }
      />

      {message ? (
        <div className="alert alert--error" role="alert">
          <div className="alert__body">{message}</div>
        </div>
      ) : null}

      {devices.busy ? (
        <LoadingState label="Loading router devices" rows={3} />
      ) : devices.blocked ? null : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconAssets size={18} />}
            title="No router devices"
          >
            Register a router device (for example one the scan identified) to manage it here.
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <CardHead
            title="Router devices"
            sub={`${rows.length} ${rows.length === 1 ? 'device' : 'devices'} on this site.`}
          />
          <CardBody>
            <ul className="review-list">
              {rows.map((device) => {
                const supported = ACTIONS.filter((action) => device.capabilities[action.capability]);
                return (
                  <li key={device.id} className="review-item">
                    <div className="review-head">
                      <p className="review-title">{displayName(device)}</p>
                      <Badge tone="muted">{device.driver}</Badge>
                    </div>
                    <p className="review-seen">
                      {device.address ?? 'no address'}
                      {device.macAddress ? `, MAC ${device.macAddress}` : ''}
                      {device.state ? `, ${device.state}` : ''}
                    </p>
                    <div className="review-actions">
                      {supported.map((action) => (
                        <button
                          key={action.action}
                          type="button"
                          className="btn btn--sm btn--primary"
                          disabled={busyId === `${device.id}:${action.action}`}
                          onClick={() => void runCommand(device.id, action.action)}
                        >
                          {action.action}
                        </button>
                      ))}
                      {supported.length === 0 ? (
                        <span className="review-seen">No supported actions yet.</span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHead
          title="Change something on the router"
          sub="A change is queued for the connector, which talks to the router inside the client's network."
        />
        <CardBody>
          {rows.length === 0 ? (
            <EmptyState title="No router is set up for this site yet">
              The connector has to know the router before it can change anything on it. Add the entry
              below to routers.json on the connector machine, then come back.
            </EmptyState>
          ) : (
            <DeviceOrderForm siteId={siteId} routerOptions={routerOptions} enabled />
          )}

          <details>
            <summary>Where the router&apos;s password goes</summary>
            <p className="muted">
              On the connector machine, in <code>routers.json</code> next to its configuration. It is
              never typed here and never sent through the queue, so a client&apos;s router password does
              not live in this app or in its database.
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
              Drivers in this build: {KNOWN_DRIVERS.map((driver) => driver.label).join(', ')}. None of
              them has been run against a real router yet, so treat the first change on a live site as
              a test.
            </p>
          </details>
        </CardBody>
      </Card>

      {commands.busy ? null : (commands.data ?? []).length > 0 ? (
        <Card>
          <CardHead title="Recent commands" sub="The latest management commands queued for this site." />
          <CardBody>
            <ul className="review-list">
              {(commands.data ?? []).slice(0, 10).map((command) => (
                <li key={command.id} className="review-item">
                  <div className="review-head">
                    <p className="review-title">
                      {command.action} · {command.status}
                    </p>
                    <Badge tone={command.status === 'succeeded' ? 'success' : 'muted'}>{command.status}</Badge>
                  </div>
                  <p className="review-seen">device {command.deviceKey}</p>
                  {command.error ? <p className="review-seen">{command.error}</p> : null}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
