'use client';

import { useParams } from 'next/navigation';
import type { SiteSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { Card, CardBody, CardHead, Kv, LoadingState, PageHeader, ResourceAlerts, Stat } from '@/components/ui';
import { useApi } from '@/lib/use-api';

interface Report {
  id: string;
  kind: string;
  agentVersion: string;
  byteSize: number;
  receivedAt: string;
  summary: Record<string, unknown>;
  payload: Record<string, unknown>;
}

function text(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/**
 * One diagnostic bundle, as the agent uploaded it.
 *
 * The whole document is shown, not a summary of it: a bundle is what a person reads when the
 * panel cannot answer the question, and hiding half of it would send them back to the machine.
 * The numbers that matter are lifted to the top so the JSON is the second thing read, not the
 * first.
 */
export default function ConnectorReportPage() {
  const params = useParams<{ siteId: string; reportId: string }>();
  const siteId = params?.siteId ?? '';
  const reportId = params?.reportId ?? '';

  const site = useApi<SiteSummary>(siteId ? `/api/v1/sites/${siteId}` : null);
  const report = useApi<Report>(reportId ? `/api/v1/sites/${siteId}/connector-reports/${reportId}` : null);

  useBreadcrumbs([
    { label: 'Sites', href: '/sites' },
    { label: site.data?.name ?? 'Site', href: `/sites/${siteId}` },
    { label: 'Connector', href: `/sites/${siteId}/connector` },
    { label: 'Report' },
  ]);

  return (
    <>
      <PageHeader
        title="Connector report"
        subtitle="What the agent on the machine sent: versions, logs, the last scan and the reason behind the last failure."
        actions={
          <a className="btn" href={`/sites/${siteId}/connector`}>
            Back to the connector
          </a>
        }
      />

      <ResourceAlerts resource={report} what="the report" />

      {report.busy ? (
        <LoadingState label="Loading the report" rows={4} />
      ) : report.data ? (
        <>
          <Card>
            <CardHead
              title="In short"
              sub={`Uploaded ${new Date(report.data.receivedAt).toLocaleString()}, agent ${report.data.agentVersion}, ${Math.max(1, Math.round(report.data.byteSize / 1024))} KB.`}
            />
            <CardBody>
              <div className="stat-row">
                <Stat label="State" value={text(report.data.summary.state)} hint="What the agent said it was doing" />
                <Stat
                  label="Last scan"
                  value={report.data.summary.lastRunAt ? new Date(String(report.data.summary.lastRunAt)).toLocaleString() : 'None'}
                  hint="When it last finished a scan"
                />
                <Stat
                  label="Devices found"
                  value={text(report.data.summary.devicesIdentified)}
                  hint="From that scan"
                />
                <Stat label="Log lines" value={text(report.data.summary.logLines)} hint="Included below" />
              </div>
              <Kv
                items={[
                  { label: 'Machine', value: text(report.data.summary.machineName) },
                  { label: 'Last error code', value: text(report.data.summary.lastErrorCode) },
                  { label: 'Waiting to send', value: text(report.data.summary.spoolDepth) },
                ]}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHead title="The whole bundle" sub="Exactly what the agent uploaded, formatted." />
            <CardBody>
              <pre className="mono small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 }}>
                {JSON.stringify(report.data.payload, null, 2)}
              </pre>
            </CardBody>
          </Card>
        </>
      ) : (
        <Card>
          <CardBody>
            <p className="muted">This report is not there. It may have been deleted, or the link may be wrong.</p>
          </CardBody>
        </Card>
      )}
    </>
  );
}
