'use client';

import { useState } from 'react';
import Link from 'next/link';
import { bffFetch } from '../../lib/session-client';

/**
 * Asks for a reset link. The answer never says whether the address has an account:
 * that is the difference between a reset form and a way to enumerate who works here.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await bffFetch('/auth/recover', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      if (response.ok) {
        setSent(true);
        return;
      }
      const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      setError(body.error?.message ?? 'Could not start the reset. Try again in a moment.');
    } catch {
      setError('The API did not answer. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Reset your password</h1>
      {sent ? (
        <>
          <p>
            If that address has an account, a reset link is on its way. It is good for one
            use, so open it in this browser and choose a new password.
          </p>
          <p>
            Nothing arrived? Check the spam folder, or <Link href="/forgot-password">try again</Link>.
          </p>
        </>
      ) : (
        <form onSubmit={onSubmit}>
          <p>
            <label htmlFor="email">Email</label>
            <br />
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </p>
          <button type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send the reset link'}
          </button>
          {error ? (
            <p role="alert" style={{ color: '#b91c1c' }}>
              {error}
            </p>
          ) : null}
        </form>
      )}
      <p>
        <Link href="/signin">Back to sign in</Link>
      </p>
    </main>
  );
}
