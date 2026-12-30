'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PASSWORD_POLICY_VERSION, PASSWORD_RULE_SUMMARY } from '@techmap/contracts';
import { Alert, Field } from '@/components/ui';
import { IconGrid } from '@/components/ui/icons';
import { passwordProblem } from '@/lib/password-policy';
import { apiFetch, signUp } from '@/lib/session-client';
import { clearApiCache } from '@/lib/use-api';

/**
 * Create an account with an email address and a password.
 *
 * Until now the only way in was Google: the identity provider created the account on
 * the first consent, and there was no form anywhere for a person who does not use
 * Google. This screen is that form. It is the sign-in screen's twin on purpose - same
 * card, same fields, same words - because it is the same front door with one more
 * field, not a separate product.
 *
 * Two endings, and the identity provider decides which: a session (the person is in,
 * and lands on the product) or a confirmation link (the project requires a confirmed
 * address, so there is no session yet and the screen says exactly that instead of
 * pretending). The password is checked against the same rule the change screen
 * enforces, and recorded as satisfied, because the app watched the person type it.
 */
export default function SignUpPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [awaitingEmail, setAwaitingEmail] = useState('');

  const ruleProblem = password === '' ? null : passwordProblem(password, email);
  const mismatch = confirmation !== '' && confirmation !== password;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const complaint = passwordProblem(password, email);
    if (complaint) {
      setError(complaint);
      return;
    }
    if (password !== confirmation) {
      setError('The two passwords are not the same.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const result = await signUp(email.trim(), password);
      if (result.status === 'confirmation_required') {
        setAwaitingEmail(email.trim());
        return;
      }

      // The app has just watched this password being set under its own rule, so the
      // change-password wall would be a second demand for the same thing.
      await apiFetch('/api/v1/me/password-policy', {
        method: 'POST',
        body: JSON.stringify({ version: PASSWORD_POLICY_VERSION }),
      }).catch(() => null);
      clearApiCache();
      router.replace('/customers');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That account could not be created.');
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

        <h1 className="auth__title">Create your account</h1>
        <p className="auth__sub">
          An email address and a password is all it takes. You can create your company on the next
          screen, or accept an invitation from a company that is already here.
        </p>

        {awaitingEmail ? (
          <>
            <Alert tone="info" title="Check your email">
              We sent a confirmation link to <strong>{awaitingEmail}</strong>. Open it, then sign in
              with the password you just chose.
            </Alert>
            <p className="auth__foot">
              <Link href="/signin">Go to sign in</Link>
            </p>
          </>
        ) : (
          <>
            {error ? <Alert tone="error">{error}</Alert> : null}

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

              <Field
                label="Password"
                htmlFor="new-password"
                hint={PASSWORD_RULE_SUMMARY}
                {...(ruleProblem ? { error: ruleProblem } : {})}
              >
                <input
                  id="new-password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </Field>

              <Field
                label="Repeat the password"
                htmlFor="confirm-password"
                {...(mismatch ? { error: 'The two passwords are not the same.' } : {})}
              >
                <input
                  id="confirm-password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  required
                />
              </Field>

              <button className="btn btn--primary auth__submit" type="submit" disabled={busy}>
                {busy ? 'Creating your account…' : 'Create account'}
              </button>
            </form>

            <p className="auth__foot">
              Already have an account? <Link href="/signin">Sign in</Link>
            </p>
            <p className="auth__note">
              Prefer Google? <Link href="/signin">Continue with Google</Link> on the sign-in screen
              creates the same account from the same address.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
