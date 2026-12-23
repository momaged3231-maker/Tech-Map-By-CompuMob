'use client';

import { useEffect, useState } from 'react';
import { DOCUMENT_KINDS, type DocumentKind } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, useApi, usePagedApi } from '../../lib/use-api';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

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
}

export default function DocumentsPage() {
  const customers = useApi<Customer[]>('/api/v1/customers?limit=100');
  const [customerId, setCustomerId] = useState('');
  const sites = useApi<Site[]>(customerId ? `/api/v1/sites?customerId=${customerId}&limit=100` : null);
  const [siteId, setSiteId] = useState('');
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
    const first = sites.data?.[0];
    if (!siteId && first) setSiteId(first.id);
  }, [sites.data, siteId]);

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
        <select
          id="customer"
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.target.value);
            setSiteId('');
          }}
        >
          {(customers.data ?? []).map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>{' '}
        <label htmlFor="site">Site</label>{' '}
        <select id="site" value={siteId} onChange={(event) => setSiteId(event.target.value)}>
          {(sites.data ?? []).map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </p>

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
              <strong>{document.title}</strong> <small>({document.kind}, {document.originalFilename})</small>{' '}
              <button type="button" onClick={() => void onDownload(document.id)}>
                Download
              </button>{' '}
              <button type="button" onClick={() => void onLink(document.id)}>
                Attach to this site
              </button>
            </li>
          ))}
        </ul>
      )}

      <p>
        <a href="/assets">Assets</a> · <a href="/sites">Sites</a> · <a href="/diagrams">Diagrams</a> · <a href="/networks">Networks</a> · <a href="/connections">Connections</a>
      </p>
      <SearchBox placeholder="Search by name" onSearch={setQuery} />
      <Pager page={documents.page} atFirstPage={documents.atFirstPage} onNext={documents.next} onPrevious={documents.previous} />
    </main>
  );
}
