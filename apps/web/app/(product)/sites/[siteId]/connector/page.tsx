'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import {
  Card,
  CardBody,
  CardHead,
  Field,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  Stat,
} from '@/components/ui';
import { ApiConfigError, apiFetch } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

interface Discovery {
  allowed: boolean;
  allowedAt: string | null;
  subnets: string[];
}

interface Heartbeat {
  state: string;
  spoolDepth: number;
  oldestSpooledAt: string | null;
  lastRunAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  agentVersion: string;
  receivedAt: string;
}

interface HeartbeatError {
  code: string | null;
  message: string | null;
  recordedAt: string;
}

interface IssuedCode {
  code: string;
  expiresAt: string;
  siteId: string;
}

const day = (value: string) => new Date(value).toLocaleDateString();

/**
 * A site's connector panel.
 *
 * Three things, and no ceremony: whether the client has allowed this site to be scanned and
 * since when, the code that lets an agent run here, and the tenant's SNMP v2c switch. The
 * permission is one tick with a date, which is what the product owner asked for; the ranges sit
 * beside it because an agent that does not know what it may walk cannot walk anything.
 */
/**
 * One sentence a technician can act on, built from what the connector actually reported.
 *
 * A status token beside an empty reason reads as a contradiction - "send-failed", 0 waiting,
 * nothing queued - so the sentence says what happened, when it happened, and what is waiting.
 */
function describeHeartbeat(beat: Heartbeat, error: HeartbeatError | null): string {
  const at = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'a time it did not record');
  const waiting =
    beat.spoolDepth === 0
      ? 'nothing is waiting to go'
      : `${beat.spoolDepth} ${beat.spoolDepth === 1 ? 'scan is' : 'scans are'} waiting to go`;
  switch (beat.state) {
    case 'send-failed':
      return `The last send to the server failed at ${at(error?.recordedAt ?? beat.lastRunAt ?? beat.receivedAt)}, and ${waiting}.`;
    case 'scanning':
    case 'running':
      return `It is scanning now; the last finished scan was at ${at(beat.lastRunAt)}, and ${waiting}.`;
    case 'ok':
    case 'healthy':
    case 'idle':
    case 'ready':
      return `It is running and last reported at ${at(beat.receivedAt)}, and ${waiting}.`;
    default:
      return `It last reported at ${at(beat.receivedAt)} saying it was "${beat.state}", and ${waiting}.`;
  }
}

export default function SiteConnectorPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params?.siteId ?? '';

  const site = useApi<SiteSummary>(siteId ? `/api/v1/sites/${siteId}` : null);
  const discovery = useApi<Discovery>(siteId ? `/api/v1/sites/${siteId}/discovery` : null);
  const settings = useApi<{ snmpV2cAllowed: boolean }>('/api/v1/tenant/connector-settings');
  const heartbeat = useApi<{ lastHeartbeat: Heartbeat | null; lastError: HeartbeatError | null }>(siteId ? `/api/v1/sites/${siteId}/connector-state` : null);

  useBreadcrumbs([
    { label: 'Sites', href: '/sites' },
    { label: site.data?.name ?? 'Site', href: `/sites/${siteId}` },
    { label: 'Connector' },
  ]);

  const [allowed, setAllowed] = useState(false);
  const [subnets, setSubnets] = useState('');
  const [code, setCode] = useState<IssuedCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // The form starts from what the server says, and keeps the reader's edits until saved.
  useEffect(() => {
    if (!discovery.data) return;
    setAllowed(discovery.data.allowed);
    setSubnets(discovery.data.subnets.join('\n'));
  }, [discovery.data]);

  async function call(path: string, init: RequestInit, onDone: (body: unknown) => void): Promise<void> {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await apiFetch(path, init);
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'The API refused that.');
        return;
      }
      onDone((await response.json().catch(() => ({}))) as unknown);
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

  const saveDiscovery = () =>
    void call(
      `/api/v1/sites/${siteId}/discovery`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          allowed,
          subnets: subnets
            .split(/[\s,]+/)
            .map((range) => range.trim())
            .filter((range) => range.length > 0),
        }),
      },
      () => {
        setMessage(allowed ? 'This site may be scanned.' : 'Scanning is off for this site.');
        discovery.reload();
      },
    );

  const issueCode = () =>
    void call(`/api/v1/sites/${siteId}/connector-codes`, { method: 'POST' }, (body) => {
      const issued = (body as { data?: IssuedCode }).data;
      if (issued) setCode(issued);
    });

  const setV2c = (next: boolean) =>
    void call(
      '/api/v1/tenant/connector-settings',
      { method: 'PATCH', body: JSON.stringify({ snmpV2cAllowed: next }) },
      () => {
        setMessage(`SNMP v2c is now ${next ? 'allowed' : 'not allowed'} for this tenant.`);
        settings.reload();
      },
    );

  const current = discovery.data;

  return (
    <>
      <PageHeader
        title="Connector"
        subtitle={`Discovery for ${site.data?.name ?? 'this site'}: whether it may be scanned, the code that lets an agent run here, and what the agent is allowed to speak.`}
        actions={
          site.data ? (
            <a className="btn" href={`/sites/${siteId}`}>
              Open site
            </a>
          ) : null
        }
      />

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <div className="alert alert--error" role="alert">
          <div className="alert__body">{error}</div>
        </div>
      ) : null}

      <Card>
        <CardHead
          title="What the connector last reported"
          sub={
            heartbeat.busy
              ? 'Loading what the connector last reported.'
              : heartbeat.data?.lastHeartbeat
                ? `Received ${new Date(heartbeat.data.lastHeartbeat.receivedAt).toLocaleString()}, agent ${heartbeat.data.lastHeartbeat.agentVersion}.`
                : 'This site has no connector reporting yet.'
          }
        />
        <ResourceAlerts resource={heartbeat} what="the connector's report" />
        {heartbeat.busy ? (
          <LoadingState label="Loading the connector's report" rows={2} />
        ) : heartbeat.data?.lastHeartbeat ? (
          <CardBody>
            <p>{describeHeartbeat(heartbeat.data.lastHeartbeat, heartbeat.data.lastError)}</p>
            <div className="stat-row">
              <Stat
                label="Waiting to send"
                value={heartbeat.data.lastHeartbeat.spoolDepth}
                hint={
                  heartbeat.data.lastHeartbeat.spoolDepth === 0
                    ? 'Nothing is queued'
                    : `Oldest since ${heartbeat.data.lastHeartbeat.oldestSpooledAt ? new Date(heartbeat.data.lastHeartbeat.oldestSpooledAt).toLocaleString() : 'unknown'}`
                }
              />
              <Stat
                label="Last scan reported"
                value={
                  heartbeat.data.lastHeartbeat.lastRunAt
                    ? new Date(heartbeat.data.lastHeartbeat.lastRunAt).toLocaleString()
                    : 'None yet'
                }
                hint="When the agent last finished a scan"
              />
            </div>
            {heartbeat.data.lastError ? (
              <div className="alert alert--error" role="alert">
                <div className="alert__body">
                  {heartbeat.data.lastError.message ??
                    'The agent reported a failure but sent no message with it.'}{' '}
                  <span className="muted">
                    {heartbeat.data.lastError.code ? `${heartbeat.data.lastError.code}, ` : ''}
                    recorded {new Date(heartbeat.data.lastError.recordedAt).toLocaleString()}.
                  </span>
                </div>
              </div>
            ) : (
              <p className="muted">No error has been reported for this site.</p>
            )}
          </CardBody>
        ) : (
          <CardBody>
            <p className="muted">
              No connector has checked in for this site yet. Once one does, its state, what it is waiting to
              send and why anything failed appear here.
            </p>
          </CardBody>
        )}
      </Card>

      <Card>
        <CardHead
          title="Scanning this site"
          sub={
            current
              ? current.allowed
                ? `Allowed since ${day(current.allowedAt ?? '')}${current.subnets.length > 0 ? `, for ${current.subnets.join(', ')}` : ''}.`
                : 'Not allowed. No agent will scan this site.'
              : undefined
          }
        />
        <ResourceAlerts resource={discovery} what="the site's setting" />
        {discovery.busy ? (
          <LoadingState label="Loading the setting" rows={2} />
        ) : (
          <CardBody>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                saveDiscovery();
              }}
            >
              <Field label="Consent" htmlFor="discovery-allowed" hint="The client agreed this site may be scanned.">
                <label className="check">
                  <input
                    id="discovery-allowed"
                    type="checkbox"
                    checked={allowed}
                    onChange={(event) => setAllowed(event.target.checked)}
                  />
                  Scanning is allowed
                </label>
              </Field>
              <Field
                label="Ranges the agent may walk"
                htmlFor="discovery-subnets"
                hint="One per line, or comma separated."
              >
                <textarea
                  id="discovery-subnets"
                  className="input"
                  rows={3}
                  placeholder="10.20.30.0/24"
                  value={subnets}
                  onChange={(event) => setSubnets(event.target.value)}
                />
              </Field>
              <div className="row" style={{ alignItems: 'end' }}>
                <button type="submit" className="btn btn--primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save setting'}
                </button>
              </div>
            </form>
          </CardBody>
        )}
      </Card>

      <Card>
        <CardHead
          title="Enrollment code"
          sub="Single use, valid 24 hours. The technician types it into the installer on the machine that runs the agent."
          actions={
            <button type="button" className="btn btn--primary" disabled={busy} onClick={issueCode}>
              Issue a code
            </button>
          }
        />
        <CardBody>
          {code ? (
            <>
              <p className="mono" style={{ fontSize: 20, letterSpacing: '0.08em' }}>
                {code.code}
              </p>
              <p className="small muted" style={{ marginTop: 6 }}>
                Shown once, expires {day(code.expiresAt)}. The server stores only its hash, so it
                cannot be shown again: if it is lost, issue another.
              </p>
            </>
          ) : (
            <p className="small muted">No code issued in this session.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHead
          title="SNMP v2c for this tenant"
          sub="Off by default. Most cameras and small switches speak only v2c, and without it the agent sweeps but does not read those devices."
          actions={
            settings.busy ? null : (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setV2c(!(settings.data?.snmpV2cAllowed ?? false))}
              >
                {settings.data?.snmpV2cAllowed ? 'Turn v2c off' : 'Allow v2c'}
              </button>
            )
          }
        />
        <ResourceAlerts resource={settings} what="the tenant settings" />
        <CardBody>
          <p className="small">
            Currently <strong>{settings.data?.snmpV2cAllowed ? 'allowed' : 'not allowed'}</strong>.
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>
            The community string is set on the machine that runs the agent, with{' '}
            <code>TechMap.Connector.Service.exe snmp-config</code>, and never reaches this server.
            If a device refuses the credentials, the fix is on that machine, not here.
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>
            What a scan does: it pings every address in the ranges above, reads the machine&apos;s
            own ARP table, and reports what answered as candidates. SNMP is then used to name a
            device that answered - its name, interfaces, addresses, neighbours and serial
            number - so a device that does not speak SNMP is still found, just with less detail.
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>
            What it cannot do: it marks nothing online or offline, it does not scan IPv6 ranges,
            and a device that blocks ICMP and is not in the ARP cache is not found at all.
          </p>
        </CardBody>
      </Card>
    </>
  );
}
