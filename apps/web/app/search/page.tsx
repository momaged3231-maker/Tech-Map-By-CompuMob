'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { SearchMatchField, SearchResults } from '@techmap/contracts';
import { AppShell } from '../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../components/screen-state';
import { useApi } from '../../lib/use-api';

/**
 * The results page behind the search box in the shell.
 *
 * Every row says what kind of record it is and which field matched, because "why is
 * this in my results" is the question a search result has to answer: a serial number
 * and a site name look nothing alike, and the row that explains itself is the one a
 * technician trusts.
 */
const MATCH_LABEL: Readonly<Record<SearchMatchField, string>> = {
  name: 'name',
  assetTag: 'asset tag',
  serialNumber: 'serial number',
  ipAddress: 'IP address',
  macAddress: 'MAC address',
  cidr: 'CIDR',
  title: 'title',
  filename: 'filename',
};

const TYPE_LABEL: Readonly<Record<string, string>> = {
  asset: 'Asset',
  site: 'Site',
  customer: 'Customer',
  network: 'Network',
  document: 'Document',
};

function SearchView() {
  const params = useSearchParams();
  const term = (params.get('q') ?? '').trim();
  const results = useApi<SearchResults>(
    term.length >= 2 ? `/api/v1/search?q=${encodeURIComponent(term)}&limit=20` : null,
  );

  const hits = results.data?.hits ?? [];
  const truncated = results.data?.truncated ?? false;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Search</h1>
          <p className="page-sub">
            {term.length >= 2
              ? `Results for “${term}” across assets, sites, customers, networks and documents.`
              : 'Type at least two characters to search assets, sites, customers, networks and documents.'}
          </p>
        </div>
      </div>

      <ScreenAlerts resource={results} what="the search" />

      {term.length < 2 ? null : results.busy ? (
        <LoadingNote what="results" />
      ) : hits.length === 0 ? (
        <EmptyState title={`Nothing matched “${term}”`}>
          <p>
            An asset is found by its tag, its name, its serial number, the MAC of one of its
            interfaces, or an IP address on one of them. A site or a customer is found by name.
          </p>
        </EmptyState>
      ) : (
        <section>
          <h2>{hits.length} result{hits.length === 1 ? '' : 's'}</h2>
          <ul className="hit-list">
            {hits.map((hit) => (
              <li key={`${hit.type}-${hit.id}`}>
                <Link className="hit" href={hit.href}>
                  <span className="badge" data-tone="muted">
                    {TYPE_LABEL[hit.type] ?? hit.type}
                  </span>
                  <span className="hit-body">
                    <span className="hit-title">{hit.title}</span>
                    {hit.subtitle ? <span className="hit-sub">{hit.subtitle}</span> : null}
                    <span className="hit-meta">
                      Matched the {MATCH_LABEL[hit.matched] ?? hit.matched}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {truncated ? (
            <p className="page-sub">
              More records matched than are shown. Narrow the search with a longer term.
            </p>
          ) : null}
        </section>
      )}
    </>
  );
}

export default function SearchPage() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingNote what="search" />}>
        <SearchView />
      </Suspense>
    </AppShell>
  );
}
