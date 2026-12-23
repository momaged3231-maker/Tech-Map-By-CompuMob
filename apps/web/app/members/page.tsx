'use client';

import { useState } from 'react';
import { ASSIGNABLE_ROLES, type InvitationSummary, type MemberSummary } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, usePagedApi } from '../../lib/use-api';
import { Pager } from '../../components/pager';

export default function MembersPage() {
  const members = usePagedApi<MemberSummary>('/api/v1/memberships');
  const invitations = usePagedApi<InvitationSummary>('/api/v1/invitations');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const inviteLink =
    typeof window === 'undefined' ? '/members' : `${window.location.origin}/members`;

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage('Could not copy the link. Select it and copy it by hand.');
    }
  }

  async function send(path: string, init: RequestInit, onDone: () => void) {
    setMessage('');
    try {
      const response = await apiFetch(path, init);
      if (response.ok) {
        onDone();
        members.reload();
        invitations.reload();
        const body = (await response.json().catch(() => null)) as { data?: { mail?: string } } | null;
        if (body?.data?.mail === 'failed') {
          setMessage('The invitation is saved, but the email could not be sent. Share the link below instead.');
        }
        return;
      }
      const problem = await readApiError(response);
      setMessage(
        problem.code === 'PERMISSION_DENIED'
          ? 'Only an owner or an admin can manage members.'
          : problem.code === 'LAST_OWNER'
            ? 'That would leave the tenant without an active owner.'
            : problem.code === 'SELF_ROLE_CHANGE' || problem.code === 'SELF_STATUS_CHANGE'
              ? 'You cannot change your own membership.'
              : (problem.message ?? 'That did not work.'),
      );
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

  return (
    <main>
      <h1>Members</h1>

      {members.error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {members.error}{' '}
          <button type="button" onClick={() => members.reload()}>
            Try again
          </button>
        </p>
      ) : null}

      {message ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {message}
        </p>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = email.trim();
          if (!trimmed) return;
          void send('/api/v1/memberships', { method: 'POST', body: JSON.stringify({ email: trimmed, role }) }, () =>
            setEmail(''),
          );
        }}
      >
        <label htmlFor="email">Email</label>{' '}
        <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={200} />{' '}
        <label htmlFor="role">Role</label>{' '}
        <select id="role" value={role} onChange={(event) => setRole(event.target.value)}>
          {ASSIGNABLE_ROLES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>{' '}
        <button type="submit">Add or invite</button>
      </form>

      <p>
        <small>
          An invitation is emailed when the API has SMTP configured. If it is not, nothing
          is sent: share this link with the person, and they accept it after signing in with
          the invited address.
        </small>
      </p>
      <p>
        <code>{inviteLink}</code>{' '}
        <button type="button" onClick={() => void copyInviteLink()}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </p>

      {members.busy ? (
        <p>Loading…</p>
      ) : (
        <>
          <h2>Members</h2>
          {(members.data ?? []).length === 0 ? (
            <p>No members yet.</p>
          ) : (
            <ul>
              {(members.data ?? []).map((member) => (
                <li key={member.id}>
                  {member.email} <small>({member.status})</small>{' '}
                  <select
                    aria-label={`Role for ${member.email}`}
                    defaultValue={member.role}
                    onChange={(event) =>
                      void send(
                        `/api/v1/memberships/${member.id}`,
                        { method: 'PATCH', body: JSON.stringify({ role: event.target.value }) },
                        () => undefined,
                      )
                    }
                  >
                    {ASSIGNABLE_ROLES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>{' '}
                  <button
                    type="button"
                    onClick={() =>
                      void send(
                        `/api/v1/memberships/${member.id}`,
                        {
                          method: 'PATCH',
                          body: JSON.stringify({ status: member.status === 'active' ? 'suspended' : 'active' }),
                        },
                        () => undefined,
                      )
                    }
                  >
                    {member.status === 'active' ? 'Deactivate' : 'Reactivate'}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h2>Pending invitations</h2>
          {(invitations.data ?? []).filter((invitation) => invitation.status === 'pending').length === 0 ? (
            <p>No pending invitations.</p>
          ) : (
            <ul>
              {(invitations.data ?? [])
                .filter((invitation) => invitation.status === 'pending')
                .map((invitation) => (
                  <li key={invitation.id}>
                    {invitation.email} <small>({invitation.role})</small>{' '}
                    <button
                      type="button"
                      onClick={() =>
                        void send(`/api/v1/memberships/invitations/${invitation.id}/revoke`, { method: 'POST' }, () =>
                          undefined,
                        )
                      }
                    >
                      Revoke
                    </button>
                  </li>
                ))}
            </ul>
          )}

          <h2>Your invitations</h2>
          <p>
            <small>Signed in with the invited address? Accepting joins you to the tenant that invited you.</small>{' '}
            <button
              type="button"
              onClick={() =>
                void send('/api/v1/invitations/accept', { method: 'POST' }, () => setMessage('Invitations accepted.'))
              }
            >
              Accept my invitations
            </button>
          </p>
        </>
      )}

      <p>
        <a href="/customers">Customers</a> · <a href="/assets">Assets</a> · <a href="/networks">Networks</a>
      </p>
      <Pager page={members.page} atFirstPage={members.atFirstPage} onNext={members.next} onPrevious={members.previous} />
      <Pager page={invitations.page} atFirstPage={invitations.atFirstPage} onNext={invitations.next} onPrevious={invitations.previous} />
    </main>
  );
}
