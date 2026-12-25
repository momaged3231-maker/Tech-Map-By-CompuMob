'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DOCUMENT_KINDS, type DocumentKind } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { RowMenu } from '@/components/ui/menu';
import { readApiError, usePagedApi } from '@/lib/use-api';
import { EntityPicker } from '@/components/entity-picker';
import { Pager } from '@/components/pager';
import { SiteScopeFields, useSiteScope } from '@/components/site-scope';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  Filters,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
} from '@/components/ui';
import { IconDocuments, IconPlus } from '@/components/ui/icons';

interface DocumentRow {
  id: string;
  title: string;
  kind: DocumentKind;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  provenance: string;
  createdAt: string;
  version: number;
  isCurrent: boolean;
}

/**
 * The types the API accepts, mirrored into the file picker so a file the server would
 * refuse is refused before the upload starts. Keep it in step with
 * DOCUMENT_ALLOWED_MIME_TYPES in packages/contracts.
 */
const DOCUMENT_ACCEPT = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.txt',
  '.csv',
  '.docx',
  '.xlsx',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
].join(',');

const size = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * Documents: the files that describe a site - as-builts, datasheets, signed handovers.
 *
 * The list opens on all sites, because a document that exists on the customer's other site
 * is not "no documents". Uploading needs one site, so the upload card carries its own site
 * choice and says so.
 */
export default function DocumentsPage() {
  useBreadcrumbs([{ label: 'Documents' }]);

  const scope = useSiteScope({ allSites: true });
  const [query, setQuery] = useState('');
  const documents = usePagedApi<DocumentRow>(
    `/api/v1/documents?${scope.siteQuery}q=${encodeURIComponent(query)}`,
  );

  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DocumentKind>('other');
  const [uploadSiteId, setUploadSiteId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!uploadSiteId && scope.siteOptions[0]) setUploadSiteId(scope.siteOptions[0].id);
  }, [scope.siteOptions, uploadSiteId]);

  async function onUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !uploadSiteId) return;
    setError('');
    setMessage('');

    const form = new FormData();
    form.append('file', file);
    form.append('title', title.trim() || file.name);
    form.append('kind', kind);

    try {
      const response = await apiFetch('/api/v1/documents', { method: 'POST', body: form });
      if (response.status === 201) {
        const created = (await response.json().catch(() => null)) as { data?: { id?: string } } | null;
        const id = created?.data?.id;
        if (id) {
          await apiFetch(`/api/v1/documents/${id}/links`, {
            method: 'POST',
            body: JSON.stringify({ siteId: uploadSiteId }),
          }).catch(() => undefined);
        }
        setFile(null);
        setTitle('');
        setUploading(false);
        setMessage('Uploaded.');
        documents.reload();
        return;
      }
      const problem = await readApiError(response);
      setError(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot upload documents.'
          : (problem.message ?? 'Could not upload the file.'),
      );
    } catch {
      setError('The API did not answer. Try again in a moment.');
    }
  }

  async function onDownload(documentId: string) {
    setError('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}/download`);
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not prepare the download.');
        return;
      }
      const body = (await response.json()) as { data: { url: string } };
      window.open(body.data.url, '_blank', 'noopener,noreferrer');
    } catch {
      setError('The API did not answer. Try again in a moment.');
    }
  }

  /**
   * Upload a new version of a document. The old one stays in the history: this sends a file
   * to the versions endpoint, which supersedes the current row rather than overwriting it.
   */
  async function onReplace(documentId: string, chosen: File | null) {
    if (!chosen) return;
    setError('');
    const form = new FormData();
    form.append('file', chosen);
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}/versions`, {
        method: 'POST',
        body: form,
      });
      if (response.status === 201) {
        documents.reload();
        setMessage('New version saved. The previous one is kept in the history.');
        return;
      }
      const problem = await readApiError(response);
      setError(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot replace documents.'
          : problem.code === 'DOCUMENT_NOT_CURRENT'
            ? 'A newer version already replaced this one. Replace the current version instead.'
            : (problem.message ?? 'Could not upload the new version.'),
      );
    } catch {
      setError('The API did not answer. Try again in a moment.');
    }
  }

  async function onDelete(documentId: string) {
    setError('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}`, { method: 'DELETE' });
      if (response.ok) {
        documents.reload();
        setMessage('Document deleted. It stays in the activity log.');
        return;
      }
      const problem = await readApiError(response);
      setError(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot delete documents.'
          : (problem.message ?? 'Could not delete the document.'),
      );
    } catch {
      setError('The API did not answer. Try again in a moment.');
    }
  }

  async function onLink(documentId: string) {
    if (!scope.siteId) return;
    setError('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}/links`, {
        method: 'POST',
        body: JSON.stringify({ siteId: scope.siteId }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not attach the document.');
        return;
      }
      setMessage('Attached to this site.');
    } catch {
      setError('The API did not answer. Try again in a moment.');
    }
  }

  const rows = documents.data ?? [];

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="As-builts, datasheets and handovers, filed against the site they describe."
        actions={
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setUploading((open) => !open)}
            aria-expanded={uploading}
          >
            <IconPlus size={15} /> Upload
          </button>
        }
      />

      {uploading ? (
        <Card>
          <CardHead title="Upload a document" sub="Up to 25 MiB: PDF, PNG, JPEG, WebP, TXT, CSV, DOCX or XLSX." />
          <CardBody>
            <form onSubmit={onUpload} className="form-grid">
              <Field label="File" htmlFor="document-file">
                <input
                  id="document-file"
                  className="input"
                  type="file"
                  accept={DOCUMENT_ACCEPT}
                  onChange={(event) => {
                    const chosen = event.target.files?.[0] ?? null;
                    setFile(chosen);
                    if (chosen && !title) setTitle(chosen.name);
                  }}
                />
              </Field>
              <Field label="Title" htmlFor="document-title">
                <input
                  id="document-title"
                  className="input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={200}
                />
              </Field>
              <Field label="Kind" htmlFor="document-kind">
                <select
                  id="document-kind"
                  className="select"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as DocumentKind)}
                >
                  {DOCUMENT_KINDS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Site" htmlFor="document-site" hint="A document is filed against one site.">
                <EntityPicker
                  id="document-site"
                  label="Site"
                  source={{ ...scope.sites, data: scope.siteOptions }}
                  value={uploadSiteId}
                  onChange={setUploadSiteId}
                  emptyLabel="Choose a site"
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn--primary" disabled={!file || !uploadSiteId}>
                  Upload document
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setUploading(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : null}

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

      <Filters
        search={<SearchInput inline value={query} onChange={setQuery} placeholder="Search documents" />}
        active={[
          ...(scope.chosenSite
            ? [
                {
                  key: 'site',
                  label: 'Site',
                  value: scope.chosenSite.name,
                  onClear: () => scope.setSiteId(''),
                },
              ]
            : []),
        ]}
        summary={<span className="small muted">{documents.busy ? 'Loading…' : `${rows.length} shown`}</span>}
        panel={<SiteScopeFields scope={scope} allSites />}
      />

      <Card>
        <CardHead
          title="Files"
          sub={scope.chosenSite ? undefined : 'Across every site this account can see.'}
        />
        <ResourceAlerts resource={documents} what="documents" />

        {documents.busy ? (
          <LoadingState label="Loading documents" rows={3} />
        ) : documents.blocked ? null : rows.length === 0 ? (
          <EmptyState
            icon={<IconDocuments size={18} />}
            title={query.trim() ? 'No documents match this search' : 'No documents yet'}
            action={
              <button type="button" className="btn btn--primary" onClick={() => setUploading(true)}>
                <IconPlus size={15} /> Upload the first document
              </button>
            }
          >
            {query.trim()
              ? 'Try a shorter search, or clear the site filter.'
              : 'File the as-built, the datasheet or the signed handover against its site, so the next person finds it.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Document</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Size</th>
                    <th scope="col">Version</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((document) => (
                    <tr key={document.id}>
                      <th scope="row" data-label="Document">
                        <Link href={`/documents/${document.id}`}>{document.title}</Link>
                        <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                          {document.originalFilename}
                        </span>
                      </th>
                      <td data-label="Kind">
                        <Badge>{document.kind}</Badge>
                      </td>
                      <td data-label="Size" className="muted nowrap">
                        {size(document.byteSize)}
                      </td>
                      <td data-label="Version" className="muted nowrap">
                        v{document.version}
                        {document.isCurrent ? null : ' · replaced'}
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn--sm btn--primary"
                            onClick={() => void onDownload(document.id)}
                          >
                            Download
                          </button>
                          <RowMenu label={`More actions for ${document.title}`}>
                            {scope.siteId ? (
                              <button type="button" onClick={() => void onLink(document.id)}>
                                Attach to this site
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => window.document.getElementById(`replace-${document.id}`)?.click()}
                            >
                              New version…
                            </button>
                            <button type="button" className="menu__danger" onClick={() => void onDelete(document.id)}>
                              Delete
                            </button>
                          </RowMenu>
                          {/* Outside the menu on purpose: closing the menu unmounts it, and a
                              file picker opened from an unmounting element is a picker that
                              sometimes never appears. */}
                          <input
                            id={`replace-${document.id}`}
                            type="file"
                            accept={DOCUMENT_ACCEPT}
                            style={{ display: 'none' }}
                            aria-label={`Replace ${document.title}`}
                            onChange={(event) => {
                              const chosen = event.target.files?.[0] ?? null;
                              void onReplace(document.id, chosen);
                              event.target.value = '';
                            }}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={documents.page}
                atFirstPage={documents.atFirstPage}
                onNext={documents.next}
                onPrevious={documents.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
