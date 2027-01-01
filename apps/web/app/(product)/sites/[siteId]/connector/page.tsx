'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { SiteTabs } from '@/components/site-tabs';
import {
  Badge,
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

interface ConnectorIdentity {
  machineName: string | null;
  agentVersion: string | null;
  lastSeenAt: string | null;
  enrolledAt: string;
  tokenExpiresAt: string;
  revoked: boolean;
}

interface CommandRow {
  id: string;
  kind: 'scan' | 'report' | 'restart' | 'update';
  status: 'queued' | 'delivered' | 'succeeded' | 'failed' | 'expired';
  payload: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
  deliveredAt: string | null;
  finishedAt: string | null;
  resultCode: string | null;
  resultMessage: string | null;
  attempts: number;
}

interface ReportRow {
  id: string;
  kind: string;
  agentVersion: string;
  byteSize: number;
  receivedAt: string;
  summary: Record<string, unknown>;
}

interface ReleaseRow {
  id: string;
  version: string;
  downloadUrl: string;
  sha256: string;
  notes: string | null;
  publishedAt: string;
}

/** What each order is, in the words a person pressing the button reads. */
const COMMANDS: { kind: CommandRow['kind']; label: string; hint: string }[] = [
  { kind: 'scan', label: 'Scan now', hint: 'Discover the devices on this site, in the next half minute.' },
  { kind: 'report', label: 'Collect a report', hint: 'Upload versions, logs, the last scan and errors.' },
  { kind: 'restart', label: 'Restart the service', hint: 'Stop and start the agent. Scans pause for a few seconds.' },
];

const statusTone: Record<CommandRow['status'], 'success' | 'warning' | 'danger' | 'info' | 'muted'> = {
  queued: 'warning',
  delivered: 'info',
  succeeded: 'success',
  failed: 'danger',
  expired: 'muted',
};

function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : '—';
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
  const heartbeat = useApi<{
    lastHeartbeat: Heartbeat | null;
    lastError: HeartbeatError | null;
    connector: ConnectorIdentity | null;
  }>(siteId ? `/api/v1/sites/${siteId}/connector-state` : null);
  const commands = useApi<CommandRow[]>(siteId ? `/api/v1/sites/${siteId}/connector-commands?limit=20` : null);
  const reports = useApi<ReportRow[]>(siteId ? `/api/v1/sites/${siteId}/connector-reports?limit=10` : null);
  const releases = useApi<ReleaseRow[]>('/api/v1/connector-releases?limit=10');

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

  const [release, setRelease] = useState({ version: '', downloadUrl: '', sha256: '' });

  /**
   * One button, one order. The server signs it; the agent picks it up within half a minute and
   * reports back, and the history below is where that answer appears.
   */
  const sendCommand = (kind: CommandRow['kind'], version?: string) =>
    void call(
      `/api/v1/sites/${siteId}/connector-commands`,
      { method: 'POST', body: JSON.stringify(version ? { kind, version } : { kind }) },
      () => {
        setMessage(
          kind === 'update'
            ? `Asked the connector to update to ${version ?? 'the newest build'}. It picks the order up within half a minute.`
            : 'Order queued. The connector picks it up within half a minute.',
        );
        commands.reload();
      },
    );

  const publishRelease = () =>
    void call(
      '/api/v1/connector-releases',
      {
        method: 'POST',
        body: JSON.stringify({
          version: release.version.trim(),
          downloadUrl: release.downloadUrl.trim(),
          sha256: release.sha256.trim(),
        }),
      },
      () => {
        setMessage(`Build ${release.version.trim()} published. It can now be sent to any connector.`);
        setRelease({ version: '', downloadUrl: '', sha256: '' });
        releases.reload();
      },
    );

  const current = discovery.data;
  const identity = heartbeat.data?.connector ?? null;
  const newestBuild = releases.data?.[0] ?? null;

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

      <SiteTabs siteId={siteId} active="connector" />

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

      <Card>
        <CardHead
          title="This machine"
          sub={
            identity
              ? `${identity.machineName ?? 'A machine with no name'} · agent ${identity.agentVersion ?? 'unknown'} · last check-in ${when(identity.lastSeenAt)}`
              : 'No connector has enrolled for this site yet.'
          }
          actions={
            <button type="button" className="btn" onClick={() => { heartbeat.reload(); commands.reload(); reports.reload(); }}>
              Refresh
            </button>
          }
        />
        <ResourceAlerts resource={heartbeat} what="the connector's identity" />
        <CardBody>
          {identity ? (
            <div className="stat-row">
              <Stat label="Machine" value={identity.machineName ?? 'Not reported'} hint="The name it enrolled with" />
              <Stat label="Agent version" value={identity.agentVersion ?? 'Unknown'} hint="What the build reports" />
              <Stat label="Last check-in" value={when(identity.lastSeenAt)} hint="A connector that stops checking in is the first thing to notice" />
            </div>
          ) : (
            <p className="muted">
              Issue an enrollment code below, install the connector on the machine, and it appears here within a
              minute of enrolling.
            </p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHead
          title="Ask the connector to do something"
          sub="The order is signed and queued here; the connector picks it up on its next check-in, about every 30 seconds."
        />
        <CardBody>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {COMMANDS.map((entry) => (
              <button
                key={entry.kind}
                type="button"
                className="btn"
                disabled={busy || !identity}
                title={entry.hint}
                onClick={() => sendCommand(entry.kind)}
              >
                {entry.label}
              </button>
            ))}
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy || !identity || !newestBuild}
              title={
                newestBuild
                  ? `Install build ${newestBuild.version} from the published link, after checking its SHA-256.`
                  : 'No build has been published yet.'
              }
              onClick={() => newestBuild && sendCommand('update', newestBuild.version)}
            >
              {newestBuild ? `Update to ${newestBuild.version}` : 'Update (no build published)'}
            </button>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            A connector that is switched off keeps the order for six hours (a day for an update), then it expires.
            Nothing is installed without its checksum matching.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHead title="What was asked, and what came back" sub="Newest first. An order that was never picked up says so instead of looking pending." />
        <ResourceAlerts resource={commands} what="the command history" />
        {commands.busy ? (
          <LoadingState label="Loading the command history" rows={3} />
        ) : (commands.data ?? []).length === 0 ? (
          <CardBody>
            <p className="muted">Nothing has been asked of this connector yet.</p>
          </CardBody>
        ) : (
          <CardBody tight>
            <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Asked</th>
                  <th>Outcome</th>
                  <th>What it said</th>
                </tr>
              </thead>
              <tbody>
                {(commands.data ?? []).map((command) => {
                  const version = typeof command.payload.version === 'string' ? command.payload.version : null;
                  return (
                  <tr key={command.id}>
                    <td>
                      {command.kind}
                      {command.kind === 'update' && version ? <span className="muted"> {version}</span> : null}
                    </td>
                    <td>{when(command.createdAt)}</td>
                    <td>
                      <Badge tone={statusTone[command.status]}>{command.status}</Badge>
                    </td>
                    <td className="small">
                      {command.resultMessage ?? (command.status === 'queued' ? 'Waiting for the connector' : '—')}
                      {command.resultCode ? <span className="muted"> ({command.resultCode})</span> : null}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </CardBody>
        )}
      </Card>

      <Card>
        <CardHead
          title="Diagnostic reports"
          sub="Versions, logs, the last scan and the reason behind the last failure, uploaded on request."
        />
        <ResourceAlerts resource={reports} what="the reports" />
        {reports.busy ? (
          <LoadingState label="Loading the reports" rows={2} />
        ) : (reports.data ?? []).length === 0 ? (
          <CardBody>
            <p className="muted">No report has been collected yet. Press “Collect a report” above.</p>
          </CardBody>
        ) : (
          <CardBody tight>
            <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Agent</th>
                  <th>Size</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(reports.data ?? []).map((report) => (
                  <tr key={report.id}>
                    <td>{when(report.receivedAt)}</td>
                    <td>{report.agentVersion}</td>
                    <td>{Math.max(1, Math.round(report.byteSize / 1024))} KB</td>
                    <td>
                      <a href={`/sites/${siteId}/connector/reports/${report.id}`}>Open</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </CardBody>
        )}
      </Card>

      <Card>
        <CardHead
          title="Connector builds"
          sub="The builds an update may name. The connector checks the SHA-256 before it runs one, and refuses anything else."
        />
        <ResourceAlerts resource={releases} what="the build list" />
        <CardBody>
          {(releases.data ?? []).length === 0 ? (
            <p className="muted">No build has been published yet. Paste the link and checksum of the installer below.</p>
          ) : (
            <div>
              {(releases.data ?? []).map((entry) => (
                <div key={entry.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                  <strong>{entry.version}</strong>{' '}
                  <span className="muted small">published {when(entry.publishedAt)}</span>
                  <div className="small muted mono" style={{ wordBreak: 'break-all' }}>
                    {entry.downloadUrl}
                  </div>
                  <div className="small muted mono" style={{ wordBreak: 'break-all' }}>
                    sha256 {entry.sha256}
                  </div>
                </div>
              ))}
            </div>
          )}

          <form
            className="form-grid"
            style={{ marginTop: 12 }}
            onSubmit={(event) => {
              event.preventDefault();
              publishRelease();
            }}
          >
            <Field label="Version" htmlFor="release-version" hint="For example 1.2.0">
              <input
                id="release-version"
                className="input"
                value={release.version}
                onChange={(event) => setRelease((draft) => ({ ...draft, version: event.target.value }))}
                placeholder="1.2.0"
              />
            </Field>
            <Field label="Installer link" htmlFor="release-url" hint="Must be https.">
              <input
                id="release-url"
                className="input"
                value={release.downloadUrl}
                onChange={(event) => setRelease((draft) => ({ ...draft, downloadUrl: event.target.value }))}
                placeholder="https://github.com/…/TechMap.Connector.msi"
              />
            </Field>
            <Field label="SHA-256" htmlFor="release-sha" hint="64 hex characters. The connector refuses a build that does not match.">
              <input
                id="release-sha"
                className="input mono"
                value={release.sha256}
                onChange={(event) => setRelease((draft) => ({ ...draft, sha256: event.target.value }))}
                placeholder="e3b0c442…"
              />
            </Field>
            <div className="row" style={{ alignItems: 'end' }}>
              <button type="submit" className="btn" disabled={busy}>
                Publish build
              </button>
            </div>
          </form>
        </CardBody>
      </Card>
    </>
  );
}
