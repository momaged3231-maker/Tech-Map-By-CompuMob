'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { AuditEventSummary } from '@techmap/contracts';
import { usePagedApi } from '../../lib/use-api';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

/**
 * What happened, who did it and when.
 *
 * Every change already writes an audit row inside its own transaction; this is the
 * screen that reads them, so "who renamed this site, and when" is a question the
 * product answers instead of a question for a SQL client.
 *
 * The time is rendered from the ISO string rather than through a locale formatter:
 * the page is server-rendered too, and a locale that differs between the server and
 * the browser is a hydration mismatch for a timestamp nobody asked to localise.
 */
function when(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

export default function AuditPage() {
  const [query, setQuery] = useState('');
  const events = usePagedApi<AuditEventSummary>(`/api/v1/audit?q=${encodeURIComponent(query)}`);

  return (
    <main>
      <h1>Activity</h1>
      <p>
        <small>
          Every change in this tenant is recorded with the person who made it. Search by
          what happened (<code>site.renamed</code>), the kind of thing it happened to
          (<code>site</code>) or the person&apos;s email.
        </small>
      </p>

      {events.error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {events.error}{' '}
          {events.canRetry ? (
            <button type="button" onClick={() => events.reload()}>
              Try again
            </button>
          ) : null}
        </p>
      ) : null}

      <SearchBox placeholder="Search by action, target or person" onSearch={setQuery} />

      {events.busy ? (
        <p>Loading…</p>
      ) : (events.data ?? []).length === 0 ? (
        <p>{query ? `Nothing matches "${query}".` : 'No changes recorded yet.'}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">When (UTC)</th>
              <th scope="col">Who</th>
              <th scope="col">What</th>
              <th scope="col">Target</th>
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {(events.data ?? []).map((event) => (
              <tr key={event.id}>
                <td title={event.createdAt}>
                  <small>{when(event.createdAt)}</small>
                </td>
                <td>{event.actorEmail ?? <small>unknown</small>}</td>
                <td>
                  <code>{event.action}</code>
                </td>
                <td>
                  {event.targetType}
                  {event.targetId ? <small> {event.targetId.slice(0, 8)}</small> : null}
                </td>
                <td>
                  {event.outcome === 'failure' ? (
                    <small style={{ color: '#b91c1c' }}>failed</small>
                  ) : (
                    <small style={{ color: '#166534' }}>done</small>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Pager page={events.page} atFirstPage={events.atFirstPage} onNext={events.next} onPrevious={events.previous} />

      <p>
        <Link href="/sites">Sites</Link> · <Link href="/members">Members</Link> · <Link href="/customers">Customers</Link>
      </p>
    </main>
  );
}
