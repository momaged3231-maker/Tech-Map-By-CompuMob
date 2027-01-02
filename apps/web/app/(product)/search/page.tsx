'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { SearchMatchField, SearchResults } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  LoadingState,
  PageHeader,
  ResourceAlerts,
} from '@/components/ui';
import { IconSearch } from '@/components/ui/icons';
import { useApi } from '@/lib/use-api';

/**
 * The results page behind the search box in the shell.
 *
 * Every row says what kind of record it is and which field matched, because "why is this in
 * my results" is the question a search result has to answer: a serial number and a site name
 * look nothing alike, and the row that explains itself is the one a technician trusts.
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
  label: 'label',
  device: 'device at one end',
};

const TYPE_LABEL: Readonly<Record<string, string>> = {
  asset: 'Asset',
  site: 'Site',
  customer: 'Customer',
  network: 'Network',
  document: 'Document',
  connection: 'Connection',
};

function SearchView() {
  const params = useSearchParams();
  const term = (params.get('q') ?? '').trim();
  const results = useApi<SearchResults>(
    term.length >= 2 ? `/api/v1/search?q=${encodeURIComponent(term)}&limit=20` : null,
  );

  useBreadcrumbs([{ label: 'Search' }]);

  const hits = results.data?.hits ?? [];
  const truncated = results.data?.truncated ?? false;

  return (
    <>
      <PageHeader
        title="Search"
        subtitle={
          term.length >= 2
            ? `Results for “${term}” across assets, sites, customers, networks, connections and documents.`
            : 'Type at least two characters in the search box above: an asset tag, a serial, an IP, a MAC, a site or a customer.'
        }
      />

      <ResourceAlerts resource={results} what="the search" />

      {term.length < 2 ? (
        <Card>
          <EmptyState icon={<IconSearch size={18} />} title="Search the whole product">
            An asset is found by its tag, its name, its serial number, the MAC of one of its
            interfaces, or an IP address on one of them. A site or a customer is found by name.
          </EmptyState>
        </Card>
      ) : results.busy ? (
        <Card>
          <LoadingState label="Searching" rows={3} />
        </Card>
      ) : hits.length === 0 ? (
        <Card>
          <EmptyState
            icon={<IconSearch size={18} />}
            title={`Nothing matched “${term}”`}
            action={
              <Link className="btn btn--sm" href="/assets">
                Browse assets instead
              </Link>
            }
          >
            Try a shorter term, a serial number without dashes, or the IP address exactly as it
            was documented.
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <CardHead
            title={`${hits.length} result${hits.length === 1 ? '' : 's'}`}
            sub={truncated ? 'More records matched than are shown; narrow the term.' : undefined}
          />
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Type</th>
                  <th scope="col">Record</th>
                  <th scope="col">Matched on</th>
                  <th scope="col" className="table__actions">
                    Open
                  </th>
                </tr>
              </thead>
              <tbody>
                {hits.map((hit) => (
                  <tr key={`${hit.type}-${hit.id}`}>
                    <td data-label="Type">
                      <Badge tone="info">{TYPE_LABEL[hit.type] ?? hit.type}</Badge>
                    </td>
                    <th scope="row" data-label="Record">
                      <Link href={hit.href}>{hit.title}</Link>
                      {hit.subtitle ? (
                        <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                          {hit.subtitle}
                        </span>
                      ) : null}
                    </th>
                    <td data-label="Matched on" className="muted">
                      {MATCH_LABEL[hit.matched] ?? hit.matched}
                    </td>
                    <td data-label="Open" className="table__actions">
                      <Link className="btn btn--sm" href={hit.href}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <LoadingState label="Loading search" rows={2} />
        </Card>
      }
    >
      <SearchView />
    </Suspense>
  );
}
