'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { MeData, TenantSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { Alert, Card, CardBody, CardHead, Field, LoadingState, PageHeader } from '@/components/ui';
import { COMPANY_NAME_MAX, companyNameProblem } from '@/lib/company';
import { ApiConfigError, ApiNetworkError, apiFetch } from '@/lib/session-client';
import { clearApiCache, readApiError, useApi } from '@/lib/use-api';

/**
 * The screen an account lands on when it is signed in and belongs to no company.
 *
 * Two ways forward, and both are here rather than behind a support address: create a
 * company and become its owner, or accept an invitation that is already waiting for
 * this email address. Before this, the product could only say "ask an owner to add
 * you", which was useless to the person who was about to become that owner.
 *
 * The frame sends people here (see the membership check in the app shell), and the
 * sidebar keeps working, so "this is not my account" is still one click away.
 */
export default function WelcomePage() {
  useBreadcrumbs([{ label: 'Your company' }]);
  const router = useRouter();
  const me = useApi<MeData>('/api/v1/me');

  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'create' | 'accept' | null>(null);

  const hasCompany = (me.data?.memberships?.length ?? 0) > 0;

  // Somebody who already belongs to a company has nothing to do on this screen.
  useEffect(() => {
    if (hasCompany) router.replace('/customers');
  }, [hasCompany, router]);

  const nameProblem = name === '' ? null : companyNameProblem(name);

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const complaint = companyNameProblem(name);
    if (complaint) {
      setError(complaint);
      return;
    }

    setBusy('create');
    setError('');
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/tenants', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim() }),
      });
      if (!response.ok) {
        const problem = await readApiError(response);
        if (problem.code === 'TENANT_ALREADY_MEMBER') {
          // Already in a company (another tab, or an invitation accepted meanwhile).
          clearApiCache();
          router.replace('/customers');
          return;
        }
        setError(problem.message ?? 'The company could not be created.');
        return;
      }

      const body = (await response.json()) as { data: TenantSummary };
      clearApiCache();
      // The owner of a company is a privileged role, so the product asks for the second
      // factor before it shows tenant data. That screen sends people on to the product
      // when no step-up is needed, so this is the right door either way.
      setMessage(`${body.data.name} is ready.`);
      router.replace('/mfa');
    } catch (caught) {
      setError(
        caught instanceof ApiConfigError
          ? caught.message
          : caught instanceof ApiNetworkError
            ? 'The API did not answer. Try again in a moment.'
            : 'The company could not be created.',
      );
    } finally {
      setBusy(null);
    }
  }

  async function onAcceptInvitation() {
    setBusy('accept');
    setError('');
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/invitations/accept', { method: 'POST' });
      if (!response.ok) {
        const problem = await readApiError(response);
        setError(problem.message ?? 'Your invitations could not be checked.');
        return;
      }
      const body = (await response.json()) as { data: { accepted: number } };
      if (body.data.accepted === 0) {
        setMessage(
          `No pending invitation is waiting for ${me.data?.email ?? 'this address'}. Ask an owner or admin of your company to invite this exact address, then try again.`,
        );
        return;
      }
      clearApiCache();
      router.replace('/customers');
    } catch (caught) {
      setError(
        caught instanceof ApiNetworkError
          ? 'The API did not answer. Try again in a moment.'
          : 'Your invitations could not be checked.',
      );
    } finally {
      setBusy(null);
    }
  }

  if (me.busy && !me.data) return <LoadingState label="Checking your account" />;

  return (
    <>
      <PageHeader
        title="Create your company"
        subtitle={
          me.data?.email
            ? `You are signed in as ${me.data.email}. A company is what holds your customers, sites, equipment and the people who work on them.`
            : 'A company is what holds your customers, sites, equipment and the people who work on them.'
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {message ? <Alert tone="info">{message}</Alert> : null}

      <div className="grid grid--2">
        <Card>
          <CardHead
            title="Create your company"
            sub="You become its owner: you can add members, customers and sites straight away."
          />
          <CardBody>
            <form onSubmit={onCreate} className="form-grid">
              <Field
                label="Company name"
                htmlFor="company-name"
                hint={`The name your team will see. Up to ${COMPANY_NAME_MAX} characters.`}
                {...(nameProblem ? { error: nameProblem } : {})}
              >
                <input
                  id="company-name"
                  className="input"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Compu Mob"
                  maxLength={COMPANY_NAME_MAX}
                  required
                />
              </Field>
              <button type="submit" className="btn btn--primary" disabled={busy !== null || name.trim() === ''}>
                {busy === 'create' ? 'Creating your company…' : 'Create your company'}
              </button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHead
            title="I have an invitation"
            sub="An owner or admin has already invited this address to their company."
          />
          <CardBody>
            <p className="page-sub">
              Accepting adds you to the company with the role they gave you. Nothing is created.
            </p>
            <button type="button" className="btn" onClick={onAcceptInvitation} disabled={busy !== null}>
              {busy === 'accept' ? 'Checking your invitations…' : 'Accept my invitation'}
            </button>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
