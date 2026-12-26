'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PASSWORD_POLICY_VERSION, PASSWORD_RULE_SUMMARY, type MeData } from '@techmap/contracts';
import { Card, CardHead, Field } from '@/components/ui';
import { passwordProblem } from '@/lib/password-policy';
import { apiFetch, changePassword } from '@/lib/session-client';
import { clearApiCache, useApi } from '@/lib/use-api';

/**
 * The screen an account lands on until it has set a password the product checked.
 *
 * It is deliberately the only thing that person can reach: the API refuses every
 * tenant-scoped call with PASSWORD_CHANGE_REQUIRED until this succeeds, so nothing
 * else in the app loads. Two things therefore matter more than anything else here:
 * that it works first time, and that it says plainly what the rule checks.
 */
export default function ChangePasswordPage() {
  const router = useRouter();
  const me = useApi<MeData>('/api/v1/me');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);

  const email = me.data?.email ?? null;
  const ruleProblem = password === '' ? null : passwordProblem(password, email);
  const mismatch = confirmation !== '' && confirmation !== password;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const complaint = passwordProblem(password, email);
    if (complaint) {
      setProblem(complaint);
      return;
    }
    if (password !== confirmation) {
      setProblem('The two passwords are not the same.');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      await changePassword(password);
      const recorded = await apiFetch('/api/v1/me/password-policy', {
        method: 'POST',
        body: JSON.stringify({ version: PASSWORD_POLICY_VERSION }),
      });
      if (!recorded.ok) {
        setProblem('The password was changed but the app could not record it. Reload the page and try again.');
        return;
      }
      clearApiCache();
      router.replace('/customers');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'That password was not accepted.';
      setNeedsCode(/two-factor/i.test(message));
      setProblem(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <Card>
        <CardHead
          title="Choose a new password"
          sub="TechMap needs a password it has checked before you carry on. Everything else is locked until this is done."
        />
        <form onSubmit={onSubmit}>
          <Field label="New password" htmlFor="new-password" hint={PASSWORD_RULE_SUMMARY}>
            <input
              id="new-password"
              className="input"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Field
            label="Repeat it"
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
            />
          </Field>
          {needsCode || me.data?.mfaRequired ? (
            <p className="page-sub">
              This account has two-factor on, so the code comes first.{' '}
              <a href="/mfa">Enter your two-factor code</a>, then come back to this page.
            </p>
          ) : null}
          {ruleProblem ? <p className="page-sub">{ruleProblem}</p> : null}
          {problem ? <p className="page-sub" style={{ color: 'var(--danger, #b42318)' }}>{problem}</p> : null}
          <button className="btn" type="submit" disabled={busy || password === '' || confirmation === ''}>
            {busy ? 'Saving' : 'Set the new password'}
          </button>
        </form>
      </Card>
    </main>
  );
}
