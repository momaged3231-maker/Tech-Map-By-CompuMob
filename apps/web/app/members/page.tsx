'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ASSIGNABLE_ROLES, type InvitationSummary, type MemberSummary } from '@techmap/contracts';
import { apiFetch } from '../../lib/session-client';
import { readApiError, useApi, usePagedApi } from '../../lib/use-api';
import { Pager } from '../../components/pager';
import { SearchBox } from '../../components/search-box';

/**
 * A status you can read at a glance: the colour carries the shape, the word carries
 * the meaning, so the difference between a pending and an accepted invitation is not
 * something you have to find in the markup.
 */
function Status({ status }: { status: string }) {
  const tone =
    status === 'active' || status === 'accepted'
      ? { color: '#166534', background: '#dcfce7' }
      : status === 'pending'
        ? { color: '#92400e', background: '#fef3c7' }
        : { color: '#334155', background: '#e2e8f0' };
  return (
    <small style={{ ...tone, padding: '1px 8px', borderRadius: 999 }}>{status}</small>
  );
}

interface Me {
  userId: string;
  email?: string;
  displayName: string | null;
}

export default function MembersPage() {
  const me = useApi<Me>('/api/v1/me');
  const [myName, setMyName] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [invitationQuery, setInvitationQuery] = useState('');
  const members = usePagedApi<MemberSummary>(`/api/v1/memberships?q=${encodeURIComponent(memberQuery)}`);
  const invitations = usePagedApi<InvitationSummary>(`/api/v1/invitations?q=${encodeURIComponent(invitationQuery)}`);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const inviteLink =
    typeof window === 'undefined' ? '/members' : `${window.location.origin}/members`;

  useEffect(() => {
    if (me.data?.displayName) setMyName(me.data.displayName);
  }, [me.data?.displayName]);

  async function onSaveName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    try {
      const response = await apiFetch('/api/v1/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: myName.trim() || null }),
      });
      if (response.ok) {
        me.reload();
        members.reload();
        setMessage('Your name is saved. It is what the member list shows.');
        return;
      }
      const problem = await readApiError(response);
      setMessage(problem.message ?? 'Could not save your name.');
    } catch {
      setMessage('The API did not answer. Try again in a moment.');
    }
  }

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

      <form onSubmit={onSaveName}>
        <label htmlFor="display-name">Your name</label>{' '}
        <input
          id="display-name"
          value={myName}
          onChange={(event) => setMyName(event.target.value)}
          maxLength={120}
          placeholder={me.data?.email ?? 'How your name appears to the team'}
        />{' '}
        <button type="submit">Save</button>{' '}
        <small>Shown instead of your email in this list. Leave it empty to go back to the email.</small>
      </form>

      {members.error || invitations.error ? (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {members.error || invitations.error}{' '}
          <button
            type="button"
            onClick={() => {
              members.reload();
              invitations.reload();
            }}
          >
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

      <h2>Members</h2>
      <SearchBox placeholder="Search by email" onSearch={setMemberQuery} />
      {members.busy ? (
        <p>Loading…</p>
      ) : (members.data ?? []).length === 0 ? (
        <p>{memberQuery ? `No members match "${memberQuery}".` : 'No members yet.'}</p>
      ) : (
        <ul>
          {(members.data ?? []).map((member) => (
            <li key={member.id}>
              {member.displayName ? (
                <>
                  {member.displayName} <small>{member.email}</small>
                </>
              ) : (
                member.email
              )}{' '}
              <Status status={member.status} />{' '}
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
      <Pager page={members.page} atFirstPage={members.atFirstPage} onNext={members.next} onPrevious={members.previous} />

      <h2>Invitations</h2>
      <p>
        <small>
          Pending invitations are waiting on the person. Accepted ones are already members;
          revoked ones can be sent again by adding the address above.
        </small>
      </p>
      <SearchBox placeholder="Search by email" onSearch={setInvitationQuery} />
      {invitations.busy ? (
        <p>Loading…</p>
      ) : (invitations.data ?? []).length === 0 ? (
        <p>{invitationQuery ? `No invitations match "${invitationQuery}".` : 'No invitations yet.'}</p>
      ) : (
        <ul>
          {(invitations.data ?? []).map((invitation) => (
            <li key={invitation.id}>
              {invitation.email} <Status status={invitation.status} /> <small>({invitation.role})</small>{' '}
              {invitation.status === 'pending' ? (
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
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Pager
        page={invitations.page}
        atFirstPage={invitations.atFirstPage}
        onNext={invitations.next}
        onPrevious={invitations.previous}
      />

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

      <p>
        <Link href="/customers">Customers</Link> · <Link href="/assets">Assets</Link> · <Link href="/networks">Networks</Link> · <Link href="/audit">Activity</Link>
      </p>
    </main>
  );
}
