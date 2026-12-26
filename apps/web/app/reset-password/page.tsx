'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { bffFetch } from '../../lib/session-client';
import { passwordProblem } from '../../lib/password-policy';
import { readRecoveryFragment, type RecoverySession } from '../../lib/recovery';

/**
 * Where a reset link lands.
 *
 * Supabase puts the recovery session in the URL fragment, which no server ever sees,
 * so the page reads it here, wipes it out of the address bar and hands it to the BFF
 * once. The tokens are kept in component state only: they are never written to
 * storage, and a reload asks for a new link rather than reusing an old one.
 */
export default function ResetPasswordPage() {
  const [session, setSession] = useState<RecoverySession | null>(null);
  const [problem, setProblem] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const [updated, setUpdated] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const link = readRecoveryFragment(window.location.hash);
    if (window.location.hash) {
      // The link carried a session; it does not belong in the address bar or history.
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (link.ok) setSession(link.session);
    else setProblem(link.message);
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    const complaint = passwordProblem(password);
    if (complaint) {
      setMessage(complaint);
      return;
    }
    if (password !== confirmation) {
      setMessage('The two passwords are not the same.');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      const response = await bffFetch('/auth/update-password', {
        method: 'POST',
        body: JSON.stringify({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          password,
        }),
      });
      if (response.ok) {
        setUpdated(true);
        setSession(null);
        setPassword('');
        setConfirmation('');
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      setMessage(body.error?.message ?? 'Could not set the password. Try again in a moment.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  if (updated) {
    return (
      <main>
        <h1>Password changed</h1>
        <p>Your new password is set, and the reset link no longer works.</p>
        <p>
          <Link href="/signin">Sign in with the new password</Link>
        </p>
      </main>
    );
  }

  if (problem) {
    return (
      <main>
        <h1>Choose a new password</h1>
        <p role="alert">{problem}</p>
        <p>
          <Link href="/forgot-password">Send a new reset link</Link>
        </p>
      </main>
    );
  }

  return (
    <main>
      <h1>Choose a new password</h1>
      <form onSubmit={onSubmit}>
        <p>
          <label htmlFor="password">New password</label>
          <br />
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </p>
        <p>
          <label htmlFor="confirmation">Repeat it</label>
          <br />
          <input
            id="confirmation"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
          />
        </p>
        <button type="submit" disabled={busy || !session}>
          {busy ? 'Saving…' : 'Set the new password'}
        </button>
        {message ? (
          <p role="alert" style={{ color: '#b91c1c' }}>
            {message}
          </p>
        ) : null}
      </form>
    </main>
  );
}
