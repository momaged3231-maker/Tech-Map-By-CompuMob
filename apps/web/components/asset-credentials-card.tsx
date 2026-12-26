'use client';

import { useState } from 'react';
import type { AssetCredentialSummary, AssetSummary, RevealedCredential } from '@techmap/contracts';
import { Badge, Card, CardBody, CardHead, EmptyState, Field, ResourceAlerts } from '@/components/ui';
import { apiFetch, completeStepUp, startStepUp } from '@/lib/session-client';
import { readApiError, useApi } from '@/lib/use-api';

interface Envelope<T> {
  data: T;
}

/**
 * The logins stored for one device.
 *
 * What this card will not do: show a password in a list, or reveal one without the
 * person proving who they are again. The secret is on screen only after a reveal and
 * only until the card is closed, and the sentence beside it says the reveal is
 * recorded, because it is.
 */
export function AssetCredentialsCard({ asset }: { asset: AssetSummary }) {
  const credentials = useApi<AssetCredentialSummary[]>(`/api/v1/assets/${asset.id}/credentials`);
  const me = useApi<{ email?: string | null }>('/api/v1/me');

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<AssetCredentialSummary | null>(null);
  const [label, setLabel] = useState('');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');

  const [revealFor, setRevealFor] = useState<AssetCredentialSummary | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState<RevealedCredential | null>(null);
  // The step-up has two stages when the account has two-factor on it: the password, then the
  // code. Keeping the stage in state is what lets the panel ask for the code without leaving
  // the card, and without the page's own session being touched.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const rows = credentials.data ?? [];

  function resetForm() {
    setAdding(false);
    setEditing(null);
    setLabel('');
    setUsername('');
    setSecret('');
  }

  function startEdit(row: AssetCredentialSummary) {
    setEditing(row);
    setAdding(true);
    setLabel(row.label);
    setUsername(row.username);
    setSecret('');
    setError('');
  }

  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const path = editing ? `/api/v1/credentials/${editing.id}` : `/api/v1/assets/${asset.id}/credentials`;
      const response = await apiFetch(path, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify({ label: label.trim(), username: username.trim(), secret }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not save this login.');
        return;
      }
      setNotice(editing ? 'Login replaced.' : 'Login stored, encrypted.');
      resetForm();
      credentials.reload();
    } catch {
      setError('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: AssetCredentialSummary) {
    if (!window.confirm(`Delete the "${row.label}" login? This removes it for good.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch(`/api/v1/credentials/${row.id}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 204) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Could not delete this login.');
        return;
      }
      if (revealed?.id === row.id) setRevealed(null);
      setNotice('Login deleted.');
      credentials.reload();
    } catch {
      setError('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  async function reveal(row: AssetCredentialSummary) {
    setRevealFor(row);
    setRevealed(null);
    setError('');
    setNotice('');
    setPassword('');
    setCode('');
    setNeedsCode(false);
    if (me.data?.email) setEmail(me.data.email);
  }

  async function revealWith(stepUpToken: string) {
    if (!revealFor) return;
    const response = await apiFetch(`/api/v1/credentials/${revealFor.id}/reveal`, {
      method: 'POST',
      headers: { 'x-techmap-step-up': stepUpToken },
    });
    if (!response.ok) {
      const problem = await readApiError(response);
      setError(problem.message ?? 'Could not reveal this password.');
      return;
    }
    const body = (await response.json()) as Envelope<RevealedCredential>;
    setRevealed(body.data);
    setPassword('');
    setCode('');
    setNeedsCode(false);
    setRevealFor(null);
    credentials.reload();
  }

  async function confirmReveal() {
    if (!revealFor) return;
    setBusy(true);
    setError('');
    try {
      const started = await startStepUp(email.trim(), password);
      if (started.needsMfa) {
        // A password alone cannot reach the assurance level a reveal needs on this account.
        // Ask for the code here rather than sending the person away from the card.
        setNeedsCode(true);
        return;
      }
      await revealWith(started.token as string);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That password was not accepted.');
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    if (!revealFor) return;
    setBusy(true);
    setError('');
    try {
      const stepUpToken = await completeStepUp(code.trim());
      await revealWith(stepUpToken);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That code was not accepted.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!revealed) return;
    try {
      await navigator.clipboard.writeText(revealed.secret);
      setNotice('Password copied.');
    } catch {
      setError('The browser would not copy. Select the text and copy it by hand.');
    }
  }

  return (
    <Card>
      <CardHead
        title="Credentials"
        sub="Logins for this device, kept so a visit does not need a phone call."
        actions={
          rows.length > 0 && !adding ? (
            <button type="button" className="btn btn--ghost" onClick={() => setAdding(true)}>
              Add login
            </button>
          ) : null
        }
      />
      <ResourceAlerts resource={credentials} what="the stored logins" />

      {notice ? <p className="page-sub">{notice}</p> : null}
      {error ? <p className="page-sub" style={{ color: 'var(--danger, #b42318)' }}>{error}</p> : null}

      {revealed ? (
        <CardBody>
          <Field label={`Password for ${revealed.username}`} htmlFor="revealed-secret">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input id="revealed-secret" className="input mono" readOnly value={revealed.secret} />
              <button type="button" className="btn btn--ghost" onClick={copy}>
                Copy
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setRevealed(null)}>
                Hide
              </button>
            </div>
          </Field>
          <p className="page-sub">
            This reveal is recorded: who asked, which device, and when. The password is not shown again unless you
            reveal it again.
          </p>
        </CardBody>
      ) : null}

      {revealFor ? (
        <CardBody>
          {needsCode ? (
            <>
              <Field
                label="Your two-factor code"
                htmlFor="step-up-code"
                hint="This account has two-factor on, so the code comes after the password."
              >
                <input
                  id="step-up-code"
                  className="input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </Field>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || code.trim() === ''}
                  onClick={submitCode}
                >
                  {busy ? 'Checking' : `Verify and reveal ${revealFor.label}`}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setNeedsCode(false);
                    setCode('');
                  }}
                >
                  Use the password again
                </button>
              </div>
            </>
          ) : (
            <>
              <Field label="Your password" htmlFor="step-up-password" hint="Re-enter it to prove it is you. The API never sees it.">
                <input
                  id="step-up-email"
                  className="input"
                  type="email"
                  placeholder="Your email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <input
                  id="step-up-password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" disabled={busy || password === ''} onClick={confirmReveal}>
                  {busy ? 'Checking' : `Reveal ${revealFor.label}`}
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setRevealFor(null)}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </CardBody>
      ) : null}

      {adding ? (
        <CardBody>
          <Field label="What this login is for" htmlFor="credential-label" hint="A short name, for example Web admin or ONVIF.">
            <input
              id="credential-label"
              className="input"
              value={label}
              maxLength={80}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Field label="Username" htmlFor="credential-username">
            <input
              id="credential-username"
              className="input"
              value={username}
              maxLength={200}
              onChange={(event) => setUsername(event.target.value)}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="credential-secret"
            hint="Encrypted before it is stored. Nobody can read it back without revealing it, and every reveal is recorded."
          >
            <input
              id="credential-secret"
              className="input"
              type="password"
              autoComplete="new-password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
            />
          </Field>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn"
              disabled={busy || label.trim() === '' || username.trim() === '' || secret === ''}
              onClick={save}
            >
              {busy ? 'Saving' : editing ? 'Replace login' : 'Store login'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </CardBody>
      ) : null}

      {rows.length === 0 && !adding ? (
        <EmptyState title="No logins stored for this device" action={<button type="button" className="btn" onClick={() => setAdding(true)}>Add a login</button>}>
          Store the login here if you want it on hand during a visit. It is encrypted, only roles that manage assets can
          store or delete one, and every reveal is written to the audit trail.
        </EmptyState>
      ) : null}

      {rows.length > 0 ? (
        <CardBody tight>
          <table className="table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Username</th>
                <th>Last revealed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.label}</td>
                  <td className="mono">{row.username}</td>
                  <td>
                    {row.lastRevealedAt ? (
                      <Badge tone="muted">{new Date(row.lastRevealedAt).toLocaleString()}</Badge>
                    ) : (
                      <span className="muted">Never</span>
                    )}
                  </td>
                  <td style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => reveal(row)}>
                      Reveal
                    </button>
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => startEdit(row)}>
                      Replace
                    </button>
                    <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => remove(row)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      ) : null}
    </Card>
  );
}
