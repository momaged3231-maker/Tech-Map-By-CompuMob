'use client';

import { useState } from 'react';
import Link from 'next/link';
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
import { IconAlert } from '@/components/ui/icons';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

type AlertKind = 'device_down' | 'device_back_up' | 'site_lost_contact' | 'undocumented_device';

interface AlertRow {
  id: string;
  kind: AlertKind;
  siteId: string;
  siteName: string;
  assetId: string | null;
  assetTag: string | null;
  assetName: string | null;
  candidateId: string | null;
  candidateName: string | null;
  candidateVendor: string | null;
  candidateAddress: string | null;
  detectedAt: string;
  resolvedAt: string | null;
  detail: Record<string, unknown>;
}

/**
 * Rendered from the ISO string rather than through a locale formatter: this page is
 * server-rendered too, and a locale that differs between server and browser is a hydration
 * mismatch on a timestamp nobody asked to localise.
 */
function when(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

function number(detail: Record<string, unknown>, key: string): number | null {
  const value = detail[key];
  return typeof value === 'number' ? value : null;
}

/** What happened, as a sentence with the numbers behind it. */
function happened(alert: AlertRow): { headline: string; why: string } {
  switch (alert.kind) {
    case 'device_down': {
      const absent = number(alert.detail, 'absentRuns');
      return {
        headline: 'Stopped answering',
        why: absent
          ? `Missing from the last ${absent} scans in a row, after answering the three before that.`
          : 'Missing from three scans in a row.',
      };
    }
    case 'device_back_up':
      return { headline: 'Came back', why: 'Answering again on this scan. The outage above is closed.' };
    case 'site_lost_contact': {
      const before = number(alert.detail, 'answeredLastScan');
      const missing = number(alert.detail, 'missingThisScan');
      return {
        headline: 'The site lost contact',
        why:
          before !== null && missing !== null
            ? `${missing} of the ${before} devices that answered the scan before were missing from this one, so this is one alert for the site instead of one per device.`
            : 'Most of the site answered the scan before this one and none of it answered this one.',
      };
    }
    case 'undocumented_device': {
      const address = typeof alert.detail.address === 'string' ? alert.detail.address : alert.candidateAddress;
      return {
        headline: 'Something new on the network',
        why: address
          ? `Seen at ${address} and not in the documentation. Nobody has accepted or ignored it yet.`
          : 'Seen on the network and not in the documentation.',
      };
    }
    default:
      return { headline: 'Change on the network', why: '' };
  }
}

/** The device, named the way the record or the scan named it, never invented. */
function subject(alert: AlertRow): string {
  if (alert.assetId) {
    return [alert.assetTag, alert.assetName].filter(Boolean).join(' · ') || 'A documented device';
  }
  return (
    alert.candidateName ??
    alert.candidateVendor ??
    alert.candidateAddress ??
    (typeof alert.detail.deviceKey === 'string' ? alert.detail.deviceKey : 'An undocumented device')
  );
}

export default function AlertsPage() {
  useBreadcrumbs([{ label: 'Alerts' }]);
  const [status, setStatus] = useState<'open' | 'all'>('open');

  const alerts = useApi<AlertRow[]>(`/api/v1/alerts?status=${status === 'open' ? 'open' : 'all'}&limit=200`);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  /**
   * One press: the alert becomes a fault on the work list.
   *
   * The API answers a second press with the fault that already exists, so the button says so
   * rather than opening the same outage twice.
   */
  async function turnIntoFault(alert: AlertRow) {
    setBusyId(alert.id);
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/alerts/${alert.id}/fault`, { method: 'POST' });
      if (response.ok) {
        setMessage('That is now a fault on the work list.');
        alerts.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'FAULT_EXISTS'
          ? 'That alert is already a fault on the work list.'
          : (problem.message ?? 'That did not work. Try again.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setBusyId(null);
    }
  }
  const rows = alerts.data ?? [];
  const open = rows.filter((alert) => alert.resolvedAt === null).length;

  return (
    <>
      <PageHeader
        title="Alerts"
        subtitle="What changed on the network: a documented device that stopped answering, a site that went quiet all at once, and something plugged in that nobody documented."
      />

      {message ? (
        <div className="alert alert--info" role="status">
          <div className="alert__body">{message}</div>
        </div>
      ) : null}

      <div className="toolbar">
        <Segmented
          label="Which alerts"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'open', label: 'Open' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="toolbar__end">
          <span className="small muted">
            {alerts.busy ? 'Loading…' : `${rows.length} shown`}
          </span>
        </div>
      </div>

      <Card>
        <CardHead
          title={status === 'open' ? 'Open alerts' : 'Every alert'}
          sub="Checked each time a scan arrives, so this is not real time: a device is reported down on the scan after the third one it misses."
        />
        <ResourceAlerts resource={alerts} what="the alerts" />

        {alerts.busy ? (
          <LoadingState label="Loading alerts" rows={3} />
        ) : alerts.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconAlert size={18} />}
            title={status === 'open' ? 'Nothing is down' : 'No alerts yet'}
          >
            {status === 'open'
              ? 'No open alerts. When a scan misses a documented device three times in a row, or finds something nobody documented, it appears here.'
              : 'Alerts start once a site has scans to compare. A device has to answer three scans before it can be missed.'}
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">What happened</th>
                  <th scope="col">Device</th>
                  <th scope="col">Site</th>
                  <th scope="col">State</th>
                  <th scope="col" className="table__actions">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((alert) => {
                  const story = happened(alert);
                  return (
                    <tr key={alert.id}>
                      <td data-label="When" className="mono muted nowrap" title={alert.detectedAt}>
                        {when(alert.detectedAt)}
                      </td>
                      <td data-label="What happened">
                        <div>
                          {alert.kind === 'site_lost_contact' ? (
                            <Badge tone="danger" dot>
                              {story.headline}
                            </Badge>
                          ) : alert.kind === 'device_back_up' ? (
                            <Badge tone="success" dot>
                              {story.headline}
                            </Badge>
                          ) : alert.kind === 'undocumented_device' ? (
                            <Badge tone="info" dot>
                              {story.headline}
                            </Badge>
                          ) : (
                            <Badge tone="warning" dot>
                              {story.headline}
                            </Badge>
                          )}
                        </div>
                        <div className="small muted">{story.why}</div>
                      </td>
                      <td data-label="Device">
                        {alert.assetId ? (
                          <Link href={`/assets/${alert.assetId}`}>{subject(alert)}</Link>
                        ) : alert.candidateId ? (
                          <Link href={`/sites/${alert.siteId}/discovery`}>{subject(alert)}</Link>
                        ) : (
                          <span className="muted">Every device on the site</span>
                        )}
                      </td>
                      <td data-label="Site">
                        <Link href={`/sites/${alert.siteId}`}>{alert.siteName}</Link>
                      </td>
                      <td data-label="State">
                        {alert.resolvedAt ? (
                          <span className="muted" title={alert.resolvedAt}>
                            Closed {when(alert.resolvedAt)}
                          </span>
                        ) : (
                          <Badge tone="warning" dot>
                            Open
                          </Badge>
                        )}
                      </td>
                      <td data-label="Actions" className="table__actions">
                        {alert.kind === 'device_back_up' ? (
                          <span className="muted small">Nothing to do</span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--sm"
                            disabled={busyId === alert.id}
                            onClick={() => turnIntoFault(alert)}
                          >
                            {busyId === alert.id ? 'Working…' : 'Turn into a fault'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 ? (
          <div className="card__foot small muted">
            {status === 'open' ? `${open} open` : `${open} open of ${rows.length}`} · times are UTC
          </div>
        ) : null}
      </Card>
    </>
  );
}
