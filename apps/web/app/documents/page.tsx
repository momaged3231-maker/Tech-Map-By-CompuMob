'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DOCUMENT_KINDS, type DocumentKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { EntityPicker, useEntityPicker } from '../../components/entity-picker';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';
import { DefaultFilterNote } from '../../components/screen-state';

interface Customer {
  id: string;
  name: string;
}

interface Site {
  id: string;
  customerId: string;
  name: string;
}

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

export default function DocumentsPage() {
  const customers = useEntityPicker<Customer>('/api/v1/customers');
  const [customerId, setCustomerId] = useState('');
  // Every site the caller can see, asked for at the same time as the customer list rather
  // than after it. The customer filter is applied here, so the screen still behaves as one
  // that fetched its sites per customer - it just does not wait two round trips to do it.
  const sites = useEntityPicker<Site>('/api/v1/sites');
  const [siteId, setSiteId] = useState('');

  // The site list is unfiltered by the API (one request, in parallel with the customer list);
  // the customer still narrows it here, so a screen shows the same sites it always did.
  const siteOptions = (sites.data ?? []).filter((site) => !customerId || site.customerId === customerId);
  // Whether a person picked the site, as opposed to the screen opening on the first one.
  const [siteChosen, setSiteChosen] = useState(false);
  const [query, setQuery] = useState('');
  const documents = usePagedApi<DocumentRow>(
    siteId ? `/api/v1/documents?siteId=${siteId}&q=${encodeURIComponent(query)}` : null,
  );

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DocumentKind>('other');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const first = customers.data?.[0];
    if (!customerId && first) setCustomerId(first.id);
  }, [customers.data, customerId]);

  useEffect(() => {
    const first = siteOptions[0];
    if (!siteId && first) setSiteId(first.id);
  }, [siteOptions, siteId]);

  async function onUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !siteId) return;
    setMessage('');

    const form = new FormData();
    form.append('file', file);
    form.append('title', title.trim() || file.name);
    form.append('kind', kind);

    try {
      const response = await apiFetch('/api/v1/documents', { method: 'POST', body: form });
      if (response.status === 201) {
        setFile(null);
        setTitle('');
        documents.reload();
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot upload documents.'
          : (problem.message ?? 'Could not upload the file.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  async function onDownload(documentId: string) {
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}/download`);
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(problem.message ?? 'Could not prepare the download.');
        return;
      }
      const body = (await response.json()) as { data: { url: string } };
      window.open(body.data.url, '_blank', 'noopener,noreferrer');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  /**
   * Upload a new version of a document. The old one stays in the history: this sends
   * a file to the versions endpoint, which supersedes the current row rather than
   * overwriting it.
   */
  async function onReplace(documentId: string, chosen: File | null) {
    if (!chosen) return;
    setMessage('');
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
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot replace documents.'
          : problem.code === 'DOCUMENT_NOT_CURRENT'
            ? 'A newer version already replaced this one. Replace the current version instead.'
            : (problem.message ?? 'Could not upload the new version.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  async function onDelete(documentId: string) {
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}`, { method: 'DELETE' });
      if (response.ok) {
        documents.reload();
        setMessage('Document deleted. It stays in the activity log.');
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Your role cannot delete documents.'
          : (problem.message ?? 'Could not delete the document.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  async function onLink(documentId: string) {
    if (!siteId) return;
    setMessage('');
    try {
      const response = await apiFetch(`/api/v1/documents/${documentId}/links`, {
        method: 'POST',
        body: JSON.stringify({ siteId }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setMessage(problem.message ?? 'Could not attach the document.');
        return;
      }
      setMessage('Attached to this site.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  const failure = customers.error || sites.error || documents.error;
  const defaultSite = siteOptions.find((site) => site.id === siteId)?.name;

  return (
    <main>
      <h1>Documents</h1>

      {failure ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {failure}{' '}
          <button
            type="button"
            onClick={() => {
              customers.reload();
              sites.reload();
              documents.reload();
            }}
          >
            Try again
          </button>
        </p>
      ) : null}

      {message ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {message}
        </p>
      ) : null}

      <p>
        <label htmlFor="customer">Customer</label>{' '}
        <EntityPicker
          id="customer"
          label="Customer"
          source={customers}
          value={customerId}
          onChange={(next) => {
            setCustomerId(next);
            setSiteId('');
          }}
        />{' '}
        <label htmlFor="site">Site</label>{' '}
        <EntityPicker
          id="site"
          label="Site"
          source={{ ...sites, data: siteOptions }}
          value={siteId}
          onChange={(next) => {
            setSiteChosen(true);
            setSiteId(next);
          }}
        />
      </p>

      {!siteChosen && defaultSite ? (
        <DefaultFilterNote what="documents" filter="site" value={defaultSite} />
      ) : null}

      <form onSubmit={onUpload}>
        <label htmlFor="file">Upload</label>{' '}
        <input
          id="file"
          type="file"
          onChange={(event) => {
            const chosen = event.target.files?.[0] ?? null;
            setFile(chosen);
            if (chosen && !title) setTitle(chosen.name);
          }}
        />{' '}
        <label htmlFor="title">Title</label>{' '}
        <input id="title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />{' '}
        <label htmlFor="kind">Kind</label>{' '}
        <select id="kind" value={kind} onChange={(event) => setKind(event.target.value as DocumentKind)}>
          {DOCUMENT_KINDS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>{' '}
        <button type="submit" disabled={!file}>
          Upload
        </button>{' '}
        <small>PDF, PNG, JPEG, WebP, text, CSV, DOCX or XLSX, up to 25 MiB.</small>
      </form>

      {documents.busy ? (
        <p>Loading…</p>
      ) : (documents.data ?? []).length === 0 ? (
        <p>No documents for this site yet.</p>
      ) : (
        <ul>
          {(documents.data ?? []).map((document) => (
            <li key={document.id}>
              <strong>{document.title}</strong>{' '}
              <small>
                ({document.kind}, {document.originalFilename}, v{document.version})
              </small>{' '}
              <button type="button" onClick={() => void onDownload(document.id)}>
                Download
              </button>{' '}
              <button type="button" onClick={() => void onLink(document.id)}>
                Attach to this site
              </button>{' '}
              <label>
                <span style={{ display: 'none' }}>Replace {document.title}</span>
                <input
                  type="file"
                  aria-label={`Replace ${document.title}`}
                  onChange={(event) => {
                    const chosen = event.target.files?.[0] ?? null;
                    void onReplace(document.id, chosen);
                    event.target.value = '';
                  }}
                />
              </label>{' '}
              <button type="button" onClick={() => void onDelete(document.id)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      <p>
        <Link href="/assets">Assets</Link> · <Link href="/sites">Sites</Link> · <Link href="/diagrams">Diagrams</Link> · <Link href="/networks">Networks</Link> · <Link href="/connections">Connections</Link>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={documents.page} atFirstPage={documents.atFirstPage} onNext={documents.next} onPrevious={documents.previous} />
    </main>
  );
}
