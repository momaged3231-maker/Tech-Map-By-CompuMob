'use client';

import { useState, type FormEvent } from 'react';
import { DOCUMENT_KINDS, type DocumentKind } from '@techmap/contracts';
import { apiFetch } from '@/lib/session-client';
import { readApiError } from '@/lib/use-api';
import { Card, CardBody, CardHead, Field } from '@/components/ui';

const DOCUMENT_ACCEPT = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
].join(',');

/**
 * The one form that files a document.
 *
 * A document is filed against one site, so it is uploaded from that site: the site is fixed
 * here, which removes the picker the tenant-wide list had to carry and the chance of filing a
 * handover under the wrong site.
 */
export function DocumentUpload({
  siteId,
  siteName,
  onUploaded,
  onCancel,
}: {
  siteId: string;
  siteName?: string | undefined;
  onUploaded?: (() => void) | undefined;
  onCancel: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DocumentKind>('other');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !siteId) return;
    setError('');
    setMessage('');
    setBusy(true);

    const form = new FormData();
    form.append('file', file);
    form.append('title', title.trim() || file.name);
    form.append('kind', kind);

    try {
      const response = await apiFetch('/api/v1/documents', { method: 'POST', body: form });
      if (response.status !== 201) {
        const problem = await readApiError(response);
        setError(
          problem.code === 'PERMISSION_DENIED'
            ? 'Your role cannot upload documents.'
            : (problem.message ?? 'Could not upload the file.'),
        );
        return;
      }
      const created = (await response.json().catch(() => null)) as { data?: { id?: string } } | null;
      const id = created?.data?.id;
      if (id) {
        await apiFetch(`/api/v1/documents/${id}/links`, {
          method: 'POST',
          body: JSON.stringify({ siteId }),
        }).catch(() => undefined);
      }
      setFile(null);
      setTitle('');
      setMessage('Uploaded.');
      onUploaded?.();
    } catch {
      setError('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHead
        title="Upload a document"
        sub={`Filed against ${siteName ?? 'this site'}. Up to 25 MiB: PDF, PNG, JPEG, WebP, TXT, CSV, DOCX or XLSX.`}
        actions={
          <button type="button" className="btn btn--sm btn--ghost" onClick={onCancel}>
            Close
          </button>
        }
      />
      <CardBody>
        <form onSubmit={onSubmit} className="form-grid">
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
          <div className="row">
            <button type="submit" className="btn btn--primary" disabled={busy || !file}>
              Upload document
            </button>
            <button type="button" className="btn btn--ghost" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
        {error ? (
          <div className="alert alert--error" role="alert">
            <div className="alert__body">{error}</div>
          </div>
        ) : null}
        {message ? <p className="small">{message}</p> : null}
      </CardBody>
    </Card>
  );
}
