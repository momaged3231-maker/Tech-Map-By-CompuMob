'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { SiteSummary } from '@techmap/contracts';
import { AppShell } from '../../../../components/app-shell';
import { LoadingNote, ScreenAlerts } from '../../../../components/screen-state';
import { ApiConfigError, apiFetch } from '../../../../lib/session-client';
import { readApiError, useApi } from '../../../../lib/use-api';

interface Discovery {
  allowed: boolean;
  allowedAt: string | null;
  subnets: string[];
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
export default function SiteConnectorPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = params?.siteId ?? '';

  const site = useApi<SiteSummary>(siteId ? `/api/v1/sites/${siteId}` : null);
  const discovery = useApi<Discovery>(siteId ? `/api/v1/sites/${siteId}/discovery` : null);
  const settings = useApi<{ snmpV2cAllowed: boolean }>('/api/v1/tenant/connector-settings');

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
    <AppShell>
      <p className="breadcrumb">
        <Link href="/sites">Sites</Link> /{' '}
        <Link href={`/sites/${siteId}`}>{site.data?.name ?? 'Site'}</Link> / Connector
      </p>

      <div className="page-head">
        <div>
          <h1>Connector</h1>
          <p className="page-sub">
            Discovery for {site.data?.name ?? 'this site'}: whether it may be scanned, the code
            that lets an agent run here, and the protocol it may speak.
          </p>
        </div>
      </div>

      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}

      <section>
        <h2>Scanning this site</h2>
        <ScreenAlerts resource={discovery} what="the site's setting" />

        {discovery.busy ? (
          <LoadingNote what="the setting" />
        ) : current ? (
          <p className="page-sub">
            {current.allowed
              ? `Allowed since ${day(current.allowedAt ?? '')}${
                  current.subnets.length > 0 ? `, for ${current.subnets.join(', ')}` : ''
                }.`
              : 'Not allowed. No agent will scan this site.'}
          </p>
        ) : null}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            saveDiscovery();
          }}
        >
          <label className="check-row" htmlFor="discovery-allowed">
            <input
              id="discovery-allowed"
              type="checkbox"
              checked={allowed}
              onChange={(event) => setAllowed(event.target.checked)}
            />{' '}
            The client agreed this site may be scanned
          </label>
          <label htmlFor="discovery-subnets">Ranges the agent may walk, one per line</label>
          <textarea
            id="discovery-subnets"
            rows={3}
            placeholder="10.20.30.0/24"
            value={subnets}
            onChange={(event) => setSubnets(event.target.value)}
          />
          <button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </form>
      </section>

      <section>
        <h2>Enrollment code</h2>
        <p className="page-sub">
          A code is single-use and lasts 24 hours. The technician types it into the installer on
          the machine that will run the agent.
        </p>
        <p>
          <button type="button" disabled={busy} onClick={issueCode}>
            Issue a code
          </button>
        </p>
        {code ? (
          <div className="code-reveal">
            <p className="code-value">{code.code}</p>
            <p className="page-sub">
              Shown once, expires {day(code.expiresAt)}. The server stores only its hash, so it
              cannot be shown again: if it is lost, issue another.
            </p>
          </div>
        ) : null}
      </section>

      <section>
        <h2>SNMP v2c for this tenant</h2>
        <ScreenAlerts resource={settings} what="the tenant settings" />
        <p className="page-sub">
          Off by default. Most cameras and small switches speak only v2c, and without this the
          agent refuses to scan - the handshake says so, and the tray explains it.
        </p>
        <p className="page-sub">
          The community string itself is set on the machine that runs the agent, with{' '}
          <code>TechMap.Connector.Service.exe snmp-config</code>, and it never reaches this
          server. We cannot see it, store it, or ask for it: if a device refuses the credentials,
          the fix is on that machine, not on this page.
        </p>
        {settings.busy ? (
          <LoadingNote what="the tenant settings" />
        ) : (
          <p className="screen-toolbar">
            <span>
              Currently <strong>{settings.data?.snmpV2cAllowed ? 'allowed' : 'not allowed'}</strong>
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => setV2c(!(settings.data?.snmpV2cAllowed ?? false))}
            >
              {settings.data?.snmpV2cAllowed ? 'Turn v2c off' : 'Allow v2c'}
            </button>
          </p>
        )}
      </section>
    </AppShell>
  );
}
