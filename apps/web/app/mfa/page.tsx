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
      if (!me.data.mfaRequired) {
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
        // The /me copy and the list copies in the GET cache were read at aal1: drop them,
        // or the banner and the empty lists survive the step-up.
        clearApiCache();
        setMode('done');
        router.replace('/customers');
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
    <main>
      <h1>Two-factor authentication</h1>

      {mode === 'loading' ? <p>Checking your account…</p> : null}

      {mode === 'enrol' && enrolment ? (
        <>
          <p>Scan this with your authenticator app, or enter the key by hand.</p>
          {enrolment.qrCode ? (
            <div
              style={{ background: '#fff', padding: 8, display: 'inline-block', border: '1px solid #e2e8f0' }}
              // The SVG comes from our own BFF over the same origin.
              dangerouslySetInnerHTML={{ __html: enrolment.qrCode }}
            />
          ) : null}
          <p>
            Manual key: <code>{enrolment.secret}</code>
          </p>
          <p style={{ wordBreak: 'break-all', fontSize: 12, color: '#475569' }}>{enrolment.uri}</p>
        </>
      ) : null}

      {mode === 'challenge' ? (
        <p>Enter the 6-digit code from your authenticator app.</p>
      ) : null}

      {mode === 'enrol' || mode === 'challenge' ? (
        <form onSubmit={onVerify}>
          <label htmlFor="code">Code</label>{' '}
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={6}
            required
          />{' '}
          <button type="submit" disabled={busy || !factorId}>
            {busy ? 'Checking…' : mode === 'enrol' ? 'Confirm and continue' : 'Verify'}
          </button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      ) : null}

      <p>
        <Link href="/signin">Sign in with another account</Link>
      </p>
    </main>
  );
}
