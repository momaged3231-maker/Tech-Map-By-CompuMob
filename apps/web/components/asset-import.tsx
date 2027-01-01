'use client';

import { useState } from 'react';
import type { AssetStatus } from '@techmap/contracts';
import { apiFetch } from '@/lib/session-client';
import { readApiError } from '@/lib/use-api';
import { Card, CardBody, CardHead, StatusPill } from '@/components/ui';

interface ImportProblem {
  line: number;
  field: string;
  message: string;
}

interface ImportPreviewRow {
  line: number;
  name: string;
  status: AssetStatus;
  serialNumber: string | null;
  notes: string | null;
  siteId: string | null;
  siteName: string | null;
  resolvedSiteId: string | null;
}

interface ImportPreview {
  rows: ImportPreviewRow[];
  problems: ImportProblem[];
  ignoredColumns: string[];
  totals: { rows: number; ready: number; blocked: number };
}

/**
 * Bulk import of assets from a spreadsheet.
 *
 * It lives with the rest of the writing - on the site page, beside the add form - so the
 * tenant-wide assets list is only ever a list. The file is checked before anything is
 * written, and the commit is all-or-nothing; each row finds its site by name, which is why
 * this card does not take one.
 */
export function AssetImport({ onImported, onClose }: { onImported: () => void; onClose: () => void }) {
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importProblems, setImportProblems] = useState<ImportProblem[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importCsv, setImportCsv] = useState('');
  const [importMessage, setImportMessage] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [imported, setImported] = useState(0);

  return (
          <Card>
            <CardHead
              title="Import assets from a spreadsheet"
              sub="Checked first: nothing is written until you press Import, and then every row is written or none is."
              actions={
                <button type="button" className="btn btn--sm btn--ghost" onClick={onClose}>
                  Close
                </button>
              }
            />
            <CardBody>
              <div className="row" style={{ marginBottom: 12 }}>
                <label className="btn" style={{ cursor: 'pointer' }}>
                  Choose CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      setImportPreview(null);
                      setImportProblems([]);
                      setImportMessage('');
                      if (!file) {
                        setImportFileName('');
                        setImportCsv('');
                        return;
                      }
                      setImportFileName(file.name);
                      void file.text().then(async (text) => {
                        setImportCsv(text);
                        setImportBusy(true);
                        try {
                          const response = await apiFetch('/api/v1/assets/import/preview', {
                            method: 'POST',
                            body: JSON.stringify({ csv: text }),
                          });
                          if (!response.ok) {
                            setImportMessage((await readApiError(response)).message ?? 'That file could not be read.');
                            return;
                          }
                          const body = (await response.json()) as { data: ImportPreview };
                          setImportPreview(body.data);
                          setImportProblems(body.data.problems);
                        } catch {
                          setImportMessage('The API did not answer. Try again in a moment.');
                        } finally {
                          setImportBusy(false);
                        }
                      });
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    void apiFetch('/api/v1/assets/import/template')
                      .then((response) => (response.ok ? response.json() : null))
                      .then((body: { data: { csv: string } } | null) => {
                        if (!body) return;
                        const url = URL.createObjectURL(new Blob([body.data.csv], { type: 'text/csv' }));
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = 'techmap-assets-template.csv';
                        link.click();
                        URL.revokeObjectURL(url);
                      })
                      .catch(() => setImportMessage('The template could not be downloaded.'));
                  }}
                >
                  Download the template
                </button>
                {importFileName ? <span className="small muted">{importFileName}</span> : null}
              </div>

              {imported > 0 ? <p className="small">{imported} assets imported.</p> : null}
            {importBusy ? <p className="small muted">Checking the file…</p> : null}
              {importMessage ? (
                <div className="alert alert--error" role="alert">
                  <div className="alert__body">{importMessage}</div>
                </div>
              ) : null}

              {importPreview ? (
                <>
                  <p className="small">
                    {importPreview.totals.rows} rows in {importFileName}: {importPreview.totals.ready} ready,{' '}
                    {importPreview.totals.blocked} with a problem.
                    {importPreview.ignoredColumns.length > 0
                      ? ` Columns this import does not read: ${importPreview.ignoredColumns.join(', ')}.`
                      : ''}
                  </p>
                  {importProblems.length > 0 ? (
                    <ul className="small" style={{ color: 'var(--danger)', margin: '8px 0 8px 18px' }}>
                      {importProblems.map((problem, index) => (
                        <li key={`${problem.line}-${problem.field}-${index}`}>
                          {problem.line === 0 ? 'File' : `Line ${problem.line}`} ({problem.field}):{' '}
                          {problem.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th scope="col">Line</th>
                          <th scope="col">Name</th>
                          <th scope="col">Site</th>
                          <th scope="col">Status</th>
                          <th scope="col">Serial</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.rows.map((row) => {
                          const blocked = importProblems.some((problem) => problem.line === row.line);
                          return (
                            <tr key={row.line} style={blocked ? { color: 'var(--danger)' } : undefined}>
                              <td data-label="Line" className="mono">
                                {row.line}
                              </td>
                              <td data-label="Name">{row.name || '—'}</td>
                              <td data-label="Site">{row.siteName ?? row.siteId ?? '—'}</td>
                              <td data-label="Status">
                                <StatusPill status={row.status} />
                              </td>
                              <td data-label="Serial" className="mono muted">
                                {row.serialNumber ?? '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={importProblems.length > 0 || importPreview.rows.length === 0}
                      onClick={() => {
                        setImportBusy(true);
                        setImportMessage('');
                        void apiFetch('/api/v1/assets/import', {
                          method: 'POST',
                          body: JSON.stringify({ csv: importCsv }),
                        })
                          .then(async (response) => {
                            if (!response.ok) {
                              const problem = await readApiError(response);
                              setImportMessage(problem.message ?? 'Nothing was imported.');
                              return;
                            }
                            const body = (await response.json()) as { data: { created: number } };
                            setImportPreview(null);
                            setImportCsv('');
                            setImportFileName('');
                            setImportMessage('');
                            setImported(body.data.created);
                            onImported();
                          })
                          .catch(() => setImportMessage('The API did not answer. Try again in a moment.'))
                          .finally(() => setImportBusy(false));
                      }}
                    >
                      Import {importPreview.totals.ready} assets
                    </button>
                    <span className="small muted">
                      {importProblems.length > 0
                        ? 'Fix the rows above, then choose the file again.'
                        : 'Every row is written, or none is.'}
                    </span>
                  </div>
                </>
              ) : null}
            </CardBody>
          </Card>
  );
}
