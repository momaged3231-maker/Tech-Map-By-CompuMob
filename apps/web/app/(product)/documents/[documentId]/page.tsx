'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { DocumentLinkSummary, DocumentSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  Kv,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  Stat,
} from '@/components/ui';
import { IconDocuments } from '@/components/ui/icons';
import { ApiConfigError, apiFetch } from '@/lib/session-client';
import { readApiError, useApi, usePagedApi } from '@/lib/use-api';

const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

const size = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * One document: the file, its version, and where it is attached.
 *
 * The download is a short-lived URL minted by the API, so the button asks for one at the
 * moment of the click rather than holding a link that has already expired.
 */
export default function DocumentDetailPage() {
  const params = useParams<{ documentId: string }>();
  const documentId = params?.documentId ?? '';

  const document = useApi<DocumentSummary>(documentId ? `/api/v1/documents/${documentId}` : null);
  const links = usePagedApi<DocumentLinkSummary>(
    documentId ? `/api/v1/documents/${documentId}/links` : null,
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const record = document.data;
  const linkRows = links.data ?? [];

  useBreadcrumbs([
    { label: 'Documents', href: '/documents' },
    { label: record?.title ?? 'Document' },
  ]);

  async function download() {
    if (!documentId) return;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}/download`);
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not get a download link for this document.');
        return;
      }
      const body = (await response.json()) as { data: { url: string } };
      window.open(body.data.url, '_blank', 'noopener');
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

  return (
    <>
      <PageHeader
        title={record?.title ?? 'Document'}
        subtitle={
          record
            ? `${record.originalFilename} · version ${record.version}${record.isCurrent ? ' · current' : ''}`
            : document.error
              ? 'This document is not available.'
              : 'Loading this document…'
        }
        actions={
          record ? (
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void download()}>
              {busy ? 'Preparing…' : 'Download'}
            </button>
          ) : null
        }
      />

      <ResourceAlerts resource={document} what="this document" />
      {error ? (
        <div className="alert alert--error" role="alert">
          <div className="alert__body">{error}</div>
        </div>
      ) : null}

      {record ? (
        <div className="stat-row">
          <Stat label="Version" value={record.version} hint={record.isCurrent ? 'Current' : 'Replaced by a newer one'} />
          <Stat label="Size" value={size(record.byteSize)} hint={record.mimeType} />
          <Stat label="Kind" value={<Badge>{record.kind}</Badge>} hint={day(record.createdAt)} />
        </div>
      ) : null}

      {record ? (
        <Card>
          <CardHead title="Overview" />
          <div className="card__body">
            <Kv
              items={[
                { label: 'Title', value: record.title },
                { label: 'File', value: <span className="mono">{record.originalFilename}</span> },
                { label: 'Type', value: record.mimeType },
                { label: 'Size', value: size(record.byteSize) },
                { label: 'Version', value: `${record.version}${record.isCurrent ? ' (current)' : ''}` },
                { label: 'Added', value: day(record.createdAt) },
                { label: 'Provenance', value: <Badge>{record.provenance}</Badge> },
                { label: 'Document ID', value: <span className="mono muted">{record.id}</span> },
              ]}
            />
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHead title="Attached to" sub="A document attached to a site appears in that site's report." />
        <ResourceAlerts resource={links} what="the attachments" />
        {links.busy ? (
          <LoadingState label="Loading attachments" rows={2} />
        ) : linkRows.length === 0 ? (
          <EmptyState
            icon={<IconDocuments size={18} />}
            title="Not attached to a site or an asset yet"
            action={
              <Link className="btn btn--sm" href="/documents">
                Attach it from the documents screen
              </Link>
            }
          >
            A file that is not attached belongs to no site, so it will not appear in a report.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Attached to</th>
                    <th scope="col">Attached on</th>
                  </tr>
                </thead>
                <tbody>
                  {linkRows.map((link) => (
                    <tr key={link.id}>
                      <th scope="row" data-label="Attached to">
                        {link.siteId ? (
                          <Link href={`/sites/${link.siteId}`}>Site {link.siteId.slice(0, 8)}</Link>
                        ) : link.assetId ? (
                          <Link href={`/assets/${link.assetId}`}>Asset {link.assetId.slice(0, 8)}</Link>
                        ) : (
                          'Unattached'
                        )}
                      </th>
                      <td data-label="Attached on" className="muted">
                        {day(link.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={links.page}
                atFirstPage={links.atFirstPage}
                onNext={links.next}
                onPrevious={links.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
