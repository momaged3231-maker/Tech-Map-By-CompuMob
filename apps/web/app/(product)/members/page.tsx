'use client';

import { useEffect, useState } from 'react';
import { ASSIGNABLE_ROLES, type InvitationSummary, type MemberSummary } from '@techmap/contracts';
import { useBreadcrumbs } from '@/components/app-shell';
import { apiFetch } from '@/lib/session-client';
import { readApiError, useApi, usePagedApi } from '@/lib/use-api';
import { Pager } from '@/components/pager';
import {
  Badge,
  Card,
  CardBody,
  CardHead,
  EmptyState,
  Field,
  LoadingState,
  PageHeader,
  ResourceAlerts,
  SearchInput,
  StatusPill,
} from '@/components/ui';
import { IconMembers, IconPlus } from '@/components/ui/icons';

interface Me {
  userId: string;
  email?: string;
  displayName: string | null;
}

export default function MembersPage() {
  useBreadcrumbs([{ label: 'Members' }]);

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
  const inviteLink = typeof window === 'undefined' ? '/members' : `${window.location.origin}/members`;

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
          setMessage('The invitation is saved, but the email could not be sent. Share the link instead.');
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

  const memberRows = members.data ?? [];
  const invitationRows = invitations.data ?? [];

  return (
    <>
      <PageHeader
        title="Members"
        subtitle="Who can see and change this tenant, and what each of them may do."
        actions={
          <button
            type="button"
            className="btn"
            onClick={() =>
              void send('/api/v1/invitations/accept', { method: 'POST' }, () =>
                setMessage('Invitations accepted.'),
              )
            }
          >
            Accept my invitations
          </button>
        }
      />

      {message ? (
        <p className="toast" role="status">
          {message}
        </p>
      ) : null}

      <div className="grid grid--2">
        <Card>
          <CardHead title="Your name" sub="Shown instead of your email in this list." />
          <CardBody>
            <form onSubmit={onSaveName} className="form-grid">
              <Field label="Display name" htmlFor="display-name">
                <input
                  id="display-name"
                  className="input"
                  value={myName}
                  onChange={(event) => setMyName(event.target.value)}
                  maxLength={120}
                  placeholder={me.data?.email ?? 'How your name appears to the team'}
                />
              </Field>
              <button type="submit" className="btn">
                Save name
              </button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHead title="Invite someone" sub="An invitation is emailed when SMTP is configured." />
          <CardBody>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = email.trim();
                if (!trimmed) return;
                void send(
                  '/api/v1/memberships',
                  { method: 'POST', body: JSON.stringify({ email: trimmed, role }) },
                  () => setEmail(''),
                );
              }}
              className="form-grid"
            >
              <Field label="Email" htmlFor="invite-email">
                <input
                  id="invite-email"
                  className="input"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={200}
                  placeholder="name@company.com"
                />
              </Field>
              <Field label="Role" htmlFor="invite-role">
                <select
                  id="invite-role"
                  className="select"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  {ASSIGNABLE_ROLES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit" className="btn btn--primary">
                <IconPlus size={15} /> Add or invite
              </button>
            </form>
            <p className="small muted" style={{ marginTop: 10 }}>
              No email configured? Share this link and they accept it after signing in with the
              invited address: <span className="mono">{inviteLink}</span>{' '}
              <button type="button" className="btn btn--sm" onClick={() => void copyInviteLink()}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHead
          title="Members"
          sub="Role decides what a person can do; status decides whether they can sign in at all."
          actions={<SearchInput inline value={memberQuery} onChange={setMemberQuery} placeholder="Search by email" />}
        />
        <ResourceAlerts resource={members} what="members" />
        {members.busy ? (
          <LoadingState label="Loading members" rows={2} />
        ) : members.blocked ? null : memberRows.length === 0 ? (
          <EmptyState
            icon={<IconMembers size={18} />}
            title={memberQuery ? 'No members match this search' : 'No members yet'}
          >
            Invite the people who document this tenant.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Role</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {memberRows.map((member) => (
                    <tr key={member.id}>
                      <th scope="row" data-label="Person">
                        {member.displayName ?? member.email}
                        {member.displayName ? (
                          <span className="small muted" style={{ display: 'block', fontWeight: 400 }}>
                            {member.email}
                          </span>
                        ) : null}
                      </th>
                      <td data-label="Role">
                        <select
                          className="select"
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
                        </select>
                      </td>
                      <td data-label="Status">
                        <StatusPill status={member.status} />
                      </td>
                      <td data-label="Actions" className="table__actions">
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() =>
                            void send(
                              `/api/v1/memberships/${member.id}`,
                              {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  status: member.status === 'active' ? 'suspended' : 'active',
                                }),
                              },
                              () => undefined,
                            )
                          }
                        >
                          {member.status === 'active' ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={members.page}
                atFirstPage={members.atFirstPage}
                onNext={members.next}
                onPrevious={members.previous}
              />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHead
          title="Invitations"
          sub="Pending invitations are waiting on the person; revoked ones can be sent again."
          actions={
            <SearchInput
              inline
              value={invitationQuery}
              onChange={setInvitationQuery}
              placeholder="Search invitations"
            />
          }
        />
        <ResourceAlerts resource={invitations} what="invitations" />
        {invitations.busy ? (
          <LoadingState label="Loading invitations" rows={2} />
        ) : invitationRows.length === 0 ? (
          <EmptyState title={invitationQuery ? 'No invitations match this search' : 'No invitations yet'}>
            Add an email above and it appears here until the person accepts.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Email</th>
                    <th scope="col">Role</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="table__actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invitationRows.map((invitation) => (
                    <tr key={invitation.id}>
                      <th scope="row" data-label="Email">
                        {invitation.email}
                      </th>
                      <td data-label="Role">
                        <Badge>{invitation.role}</Badge>
                      </td>
                      <td data-label="Status">
                        <StatusPill status={invitation.status} />
                      </td>
                      <td data-label="Actions" className="table__actions">
                        {invitation.status === 'pending' ? (
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() =>
                              void send(
                                `/api/v1/memberships/invitations/${invitation.id}/revoke`,
                                { method: 'POST' },
                                () => undefined,
                              )
                            }
                          >
                            Revoke
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card__foot">
              <Pager
                page={invitations.page}
                atFirstPage={invitations.atFirstPage}
                onNext={invitations.next}
                onPrevious={invitations.previous}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
