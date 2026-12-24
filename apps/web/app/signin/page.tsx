'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, Field } from '@/components/ui';
import { IconGrid } from '@/components/ui/icons';
import { signIn } from '@/lib/session-client';

/**
 * The front door.
 *
 * Sign-in is the first screen anyone sees, including a client in a walkthrough, so it uses
 * the product's own language: the brand mark, one card on the quiet canvas, the shared field
 * and button components, and the same alert the app uses for a refused request. It is not the
 * app shell - there is nothing to navigate to yet - but it must not look like a different
 * product.
 *
 * The two-factor hint is the way into the step-up: an account that has a factor is asked for
 * the code on the next screen, and someone already signed in at aal1 can go straight there.
 */
export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signIn(email, password);
      router.push('/customers');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth__card">
        <div className="auth__brand">
          <span className="auth__mark" aria-hidden="true">
            <IconGrid size={16} />
          </span>
          <span className="auth__wordmark">
            <strong>TechMap</strong>
            <small>by Compu Mob</small>
          </span>
        </div>

        <h1 className="auth__title">Sign in</h1>
        <p className="auth__sub">
          Document the networks Compu Mob installs and supports: customers, sites, assets and
          documents.
        </p>

        <form className="auth__form" onSubmit={onSubmit}>
          <Field label="Email" htmlFor="email">
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="username"
              placeholder="you@compumob.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoFocus
            />
          </Field>

          <Field label="Password" htmlFor="password">
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </Field>

          {error ? <Alert tone="error">{error}</Alert> : null}

          <button type="submit" className="btn btn--primary auth__submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="auth__foot">
          <Link href="/forgot-password">Forgot your password?</Link>
        </p>

        <p className="auth__note">
          Accounts with two-factor are asked for a code on the next screen.{' '}
          <Link href="/mfa">Already signed in? Enter your code</Link>
        </p>
      </div>
    </main>
  );
}
