'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ApiConfigError,
  ApiNetworkError,
  apiFetch,
  bffFetch,
  setAccessToken,
} from '../../lib/session-client';
import { clearApiCache } from '../../lib/use-api';
import { Alert, Field } from '@/components/ui';
import { IconGrid } from '@/components/ui/icons';

interface Factor {
  id: string;
  status: string;
}

interface MeResponse {
  data: { aal: 'aal1' | 'aal2'; mfaRequired: boolean };
}

interface EnrolResponse {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

/**
 * Two jobs in one screen: enrol a TOTP factor when the user has none, or step up
 * with an existing one. Either way it ends on /customers with an aal2 token.
 *
 * Reached on purpose since 2026-12-31, not on the way in: the second factor is a per-account
 * switch that is off by default (ADR-0035), and /members sends people here with `?enrol=1` when
 * they turn it on and have no factor yet. Anyone the API says needs a step-up lands here too.
 */
export default function MfaPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'loading' | 'enrol' | 'challenge' | 'done'>('loading');
  const [factorId, setFactorId] = useState('');
  const [enrolment, setEnrolment] = useState<EnrolResponse | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');

    const fail = (message: string) => {
      setError(message);
      setMode('challenge');
    };

    try {
      const meResponse = await apiFetch('/api/v1/me');
      if (!meResponse.ok) {
        fail(meResponse.status === 401 ? 'Sign in first.' : 'Could not read your session.');
        return;
      }

      const me = (await meResponse.json()) as MeResponse;
      // Since 2026-12-31 this screen is reached on purpose, not on the way in: /members sends
      // people here with ?enrol=1 when they turn their own second factor on and have no factor
      // yet. Without that, nobody is asked to step up, so the screen has nothing to do.
      const enrolling = new URLSearchParams(window.location.search).get('enrol') === '1';
      if (!me.data.mfaRequired && !enrolling) {
        router.replace('/customers');
        return;
      }

      const factorsResponse = await bffFetch('/auth/mfa/factors', { method: 'GET' });
      if (!factorsResponse.ok) {
        fail('Could not load your authenticators.');
        return;
      }
      const { factors } = (await factorsResponse.json()) as { factors: Factor[] };
      const verified = factors.find((factor) => factor.status === 'verified');
      if (verified) {
        setFactorId(verified.id);
        setMode('challenge');
        return;
      }

      const enrolResponse = await bffFetch('/auth/mfa/enroll', { method: 'POST' });
      const enrolBody = (await enrolResponse.json().catch(() => ({}))) as Partial<EnrolResponse> & {
        error?: { message?: string };
      };
      if (!enrolResponse.ok || !enrolBody.factorId) {
        fail(enrolBody.error?.message ?? 'Could not start enrolment.');
        return;
      }

      setEnrolment({
        factorId: enrolBody.factorId,
        qrCode: enrolBody.qrCode ?? '',
        secret: enrolBody.secret ?? '',
        uri: enrolBody.uri ?? '',
      });
      setFactorId(enrolBody.factorId);
      setMode('enrol');
    } catch (caught) {
      // A timeout or an unreachable API must land on a visible error, never on
      // "Checking your account…" forever.
      fail(
        caught instanceof ApiConfigError
          ? caught.message
          : caught instanceof ApiNetworkError
            ? 'The API did not answer. Try again in a moment.'
            : 'Something went wrong while checking your account.',
      );
    }
    }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await bffFetch('/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ factorId, code: code.trim() }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
        setError(body.error?.message ?? 'That code was rejected.');
        return;
      }
      // The verify response carries the aal2 token. Install it before leaving, or every
      // later call still presents the aal1 token, the API answers MFA_REQUIRED, and the
      // step-up banner reappears on the screen we just opened.
      const body = (await response.json().catch(() => ({}))) as { accessToken?: string };
      if (body.accessToken) {
        setAccessToken(body.accessToken);
        // Enrolment ends with the person's own switch on, so the next sign-in asks for the code.
        await apiFetch('/api/v1/me/second-factor', {
          method: 'PATCH',
          body: JSON.stringify({ enabled: true }),
        }).catch(() => null);
        // The /me copy and the list copies in the GET cache were read at aal1: drop them,
        // or the banner and the empty lists survive the step-up.
        clearApiCache();
        setMode('done');
        router.replace(new URLSearchParams(window.location.search).get('enrol') === '1' ? '/members' : '/customers');
        return;
      }
      // No token in the response: reload so the BFF mints one from the rotated refresh
      // cookie instead of leaving the aal1 token in memory.
      window.location.assign('/customers');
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

        <h1 className="auth__title">Two-factor authentication</h1>
        <p className="auth__sub">
          {mode === 'enrol'
            ? 'Add this account to your authenticator app, then enter the code it shows.'
            : 'Enter the six-digit code from your authenticator app to finish signing in.'}
        </p>

        {mode === 'loading' ? <p className="auth__muted">Checking your account…</p> : null}

        {mode === 'enrol' && enrolment ? (
          <div className="auth__enrol">
            {enrolment.qrCode ? (
              <div
                className="auth__qr"
                // The SVG comes from our own BFF over the same origin.
                dangerouslySetInnerHTML={{ __html: enrolment.qrCode }}
              />
            ) : null}
            <p className="auth__muted">
              Manual key <code className="auth__key">{enrolment.secret}</code>
            </p>
          </div>
        ) : null}

        {mode === 'enrol' || mode === 'challenge' ? (
          <form className="auth__form" onSubmit={onVerify}>
            <Field label="Six-digit code" htmlFor="code">
              <input
                id="code"
                className="input auth__code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                maxLength={6}
                required
                autoFocus
              />
            </Field>

            {error ? <Alert tone="error">{error}</Alert> : null}

            <button
              type="submit"
              className="btn btn--primary auth__submit"
              disabled={busy || !factorId}
            >
              {busy ? 'Checking…' : mode === 'enrol' ? 'Confirm and continue' : 'Verify'}
            </button>
          </form>
        ) : null}

        <p className="auth__foot">
          <Link href="/signin">Sign in with another account</Link>
        </p>
      </div>
    </main>
  );
}
