'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { DocumentLinkSummary, DocumentSummary } from '@techmap/contracts';
import { AppShell } from '../../../components/app-shell';
import { EmptyState, LoadingNote, ScreenAlerts } from '../../../components/screen-state';
import { Pager } from '../../../components/pager';
import { ApiConfigError, apiFetch } from '../../../lib/session-client';
import { readApiError, useApi, usePagedApi } from '../../../lib/use-api';

const day = (value: string) => new Date(value).toLocaleDateString();

const size = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * One document: the file, its version, and where it is attached.
 *
 * The download is a short-lived URL minted by the API, so the button asks for one at
 * the moment of the click rather than holding a link that has already expired.
 */
export default function DocumentDetailPage() {
  const params = useParams<{ documentId: string }>();
  const documentId = params?.documentId ?? '';

  const document = useApi<DocumentSummary>(
    documentId ? `/api/v1/documents/${documentId}` : null,
  );
  const links = usePagedApi<DocumentLinkSummary>(
    documentId ? `/api/v1/documents/${documentId}/links` : null,
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const record = document.data;
  const linkRows = links.data ?? [];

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
    <AppShell>
      <p className="breadcrumb">
        <Link href="/documents">Documents</Link> / {record?.title ?? 'Document'}
      </p>

      <div className="page-head">
        <div>
          <h1>{record?.title ?? 'Document'}</h1>
          {record ? (
            <p className="page-sub">
              {record.originalFilename} · version {record.version}
              {record.isCurrent ? ' · current' : ''}
            </p>
          ) : null}
        </div>
        {record ? (
          <button type="button" disabled={busy} onClick={() => void download()}>
            {busy ? 'Preparing…' : 'Download'}
          </button>
        ) : null}
      </div>

      <ScreenAlerts resource={document} what="this document" />
      {error ? <p role="alert">{error}</p> : null}
      {document.busy ? <LoadingNote what="this document" /> : null}

      {record ? (
        <section>
          <h2>Details</h2>
          <dl className="meta-grid">
            <div>
              <dt>Kind</dt>
              <dd>{record.kind}</dd>
            </div>
            <div>
              <dt>File</dt>
              <dd>{record.originalFilename}</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{record.mimeType}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{size(record.byteSize)}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{record.version}</dd>
            </div>
            <div>
              <dt>Added</dt>
              <dd>{day(record.createdAt)}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      <section>
        <h2>Attached to</h2>
        <ScreenAlerts resource={links} what="the attachments" />

        {links.busy ? (
          <LoadingNote what="attachments" />
        ) : linkRows.length === 0 ? (
          <EmptyState title="Not attached to a site or an asset yet">
            <p>
              A document that is attached to a site shows up in that site's report. Attaching it
              is done from the documents screen.
            </p>
          </EmptyState>
        ) : (
          <>
            <div className="table-scroll">
              <table className="table-cards">
                <thead>
                  <tr>
                    <th scope="col">Attached to</th>
                    <th scope="col">Attached on</th>
                  </tr>
                </thead>
                <tbody>
                  {linkRows.map((link) => (
                    <tr key={link.id}>
                      <th scope="row">
                        {link.siteId ? (
                          <Link href={`/sites/${link.siteId}`}>Site {link.siteId.slice(0, 8)}</Link>
                        ) : link.assetId ? (
                          <Link href={`/assets/${link.assetId}`}>
                            Asset {link.assetId.slice(0, 8)}
                          </Link>
                        ) : (
                          'Unattached'
                        )}
                      </th>
                      <td data-label="Attached on">{day(link.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              page={links.page}
              atFirstPage={links.atFirstPage}
              onNext={links.next}
              onPrevious={links.previous}
            />
          </>
        )}
      </section>
    </AppShell>
  );
}
