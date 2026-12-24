'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { AuditEventSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
  StatusPill,
} from '@/components/ui';
import { IconAudit } from '@/components/ui/icons';
import { usePagedApi } from '@/lib/use-api';

/**
 * What happened, who did it and when.
 *
 * Every change already writes an audit row inside its own transaction; this is the screen
 * that reads them, so "who renamed this site, and when" is a question the product answers
 * instead of a question for a SQL client.
 *
 * The time is rendered from the ISO string rather than through a locale formatter: the page
 * is server-rendered too, and a locale that differs between the server and the browser is a
 * hydration mismatch for a timestamp nobody asked to localise.
 */
function when(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

export default function AuditPage() {
  useBreadcrumbs([{ label: 'Audit trail' }]);

  const [query, setQuery] = useState('');
  const events = usePagedApi<AuditEventSummary>(`/api/v1/audit?q=${encodeURIComponent(query)}`);
  const rows = events.data ?? [];

  return (
    <>
      <PageHeader
        title="Audit trail"
        subtitle="Every change in this tenant, with the person who made it. Search by what happened (site.renamed), the kind of record (site) or the person's email."
      />

      <div className="toolbar">
        <SearchInput
          inline
          value={query}
          onChange={setQuery}
          placeholder="Search by action, target or person"
        />
        <div className="toolbar__end">
          <span className="small muted">{events.busy ? 'Loading…' : `${rows.length} shown`}</span>
        </div>
      </div>

      <Card>
        <CardHead title="Recorded changes" sub="Newest first, in UTC." />
        <ResourceAlerts resource={events} what="the audit trail" />

        {events.busy ? (
          <LoadingState label="Loading the audit trail" rows={3} />
        ) : events.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconAudit size={18} />}
            title={query ? `Nothing matches “${query}”` : 'No changes recorded yet'}
            action={
              query ? (
                <button type="button" className="btn" onClick={() => setQuery('')}>
                  Clear search
                </button>
              ) : null
            }
          >
            {query
              ? 'Try the action (site.renamed), the record type (site) or the email of the person.'
              : 'As soon as someone changes a record in this tenant it appears here.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Who</th>
                    <th scope="col">What</th>
                    <th scope="col">Target</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((event) => (
                    <tr key={event.id}>
                      <td data-label="When" className="mono muted nowrap" title={event.createdAt}>
                        {when(event.createdAt)}
                      </td>
                      <td data-label="Who">{event.actorEmail ?? <span className="muted">unknown</span>}</td>
                      <td data-label="What">
                        <span className="mono">{event.action}</span>
                      </td>
                      <td data-label="Target">
                        {event.targetType}
                        {event.targetId ? (
                          <span className="mono muted"> {event.targetId.slice(0, 8)}</span>
                        ) : null}
                      </td>
                      <td data-label="Result">
                        {event.outcome === 'failure' ? (
                          <Badge tone="danger" dot>
                            Failed
                          </Badge>
                        ) : (
                          <StatusPill status="active" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={events.page}
                atFirstPage={events.atFirstPage}
                onNext={events.next}
                onPrevious={events.previous}
              />
            </div>
          </>
        )}
      </Card>

      <p className="small muted">
        Related: <Link href="/members">Members</Link> · <Link href="/sites">Sites</Link> ·{' '}
        <Link href="/customers">Customers</Link>
      </p>
    </>
  );
}
