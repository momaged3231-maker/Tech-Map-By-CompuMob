# ADR: Phase 2 slice E, membership administration, archive and storage limits

**Status:** Taken by the build on 2026-12-23, pending product-owner review.
**Scope:** PRD-RBAC-003 and 005, PRD-OPS-004 / D-09, and the storage-limit
configuration the document slice left hardcoded.

---

## ADR-P2-017 — An invitation is a row; acceptance is a definer function (PRD-RBAC-003)

**Decision.**

- `tenant_invitations` holds a tenant, an email, a role and a status. A pending
  invitation is unique per tenant and email, compared case-insensitively.
- Inviting an email that already belongs to a user adds a membership directly with
  status `active`, because a membership needs a user id and we have one. Inviting an
  email nobody has signed in with creates an invitation, because inventing a user id
  would be a lie.
- Acceptance runs in `accept_tenant_invitations()`, a `SECURITY DEFINER` function
  with a pinned `search_path`. It reads the caller's verified email claim, never the
  request body, creates the profile row if this is the person's first appearance,
  and accepts only invitations whose email matches that claim.

**Alternative rejected: insert the membership directly for any email.** The row
needs `user_id`, and there is none until the person signs in. Guessing or
pre-creating an identity is how two accounts end up owning one membership.

**Alternative rejected: a signed invitation token in the URL.** It works, but it
moves the proof of identity from the verified token to a link that can be forwarded,
and it needs its own expiry and revocation logic. The email claim is already
verified by the auth provider.

**Alternative rejected: accept automatically on sign-in.** Convenient, but it means
signing in silently changes a person's tenant list, and the API cannot audit a
decision nobody made.

**Known gap.** No email is sent. The invitation exists in the product and the
invitee has to be told out of band and press "Accept my invitations". Sending mail
needs a provider decision.

---

## ADR-P2-018 — Three membership rules beyond the matrix (PRD-RBAC-005)

**Decision.** On top of "owner and admin only":

1. Nobody changes their own role or status. Otherwise an admin can promote
   themselves to owner with one request.
2. Only an owner grants or revokes the `tenant_owner` role, so an admin cannot mint
   an owner.
3. The last active owner cannot be demoted or suspended, so a tenant always keeps
   someone who can administer it.

**Alternative rejected: rely on the matrix alone.** It answers "may this role
administer membership", not "may this person grant themselves more power", which is
the escalation PRD-RBAC-005 names.

**Cost to change.** Low: three checks in one service, each with its own error code
(`SELF_ROLE_CHANGE`, `OWNER_ROLE_RESERVED`, `LAST_OWNER`).

---

## ADR-P2-019 — Archive is a timestamp on the row (D-09, PRD-OPS-004)

**Decision.** `archived_at` on customers, projects, sites, assets, networks and
connections. Archiving sets it, restoring clears it, lists exclude archived rows
unless asked (`?includeArchived=true`), and both actions write an audit event. The
row is never deleted, so history and references stay intact.

**Alternative rejected: a status column per table.** Half the tables already have a
lifecycle status (assets do), and overloading it would mean "retired" and "archived"
compete for one field.

**Alternative rejected: a separate archive table.** Moving rows breaks foreign keys
from documents, connections and diagrams, and every query would need a union.

**Known gap.** Nothing is hidden from the API, only from lists: a document link or a
connection endpoint can still point at an archived asset. That is deliberate for
now, and a "warn when referencing an archived record" rule is the next step.

---

## ADR-P2-020 — Upload limits are configuration, not constants

**Decision.** `DOCUMENT_MAX_BYTES` and `DOCUMENT_ALLOWED_MIME_TYPES` override the
defaults in `packages/contracts`. `GET /api/v1/documents/storage-policy` reports what
the API is actually enforcing so an operator can compare it with the bucket. When the
bucket refuses an upload itself, the adapter reports `BUCKET_SIZE_LIMIT` (413) or
`BUCKET_TYPE_LIMIT` (415) rather than a generic 500, because a misconfigured bucket
is a configuration fault, not a server fault.

**Alternative rejected: keep the constants and document them.** Then the only way to
bring the API under a stricter bucket is a deploy, and the failure stays opaque.

---

## ADR-P2-021 — Membership permissions (D-03 remainder)

**Decision.** `membership` is owner and admin only, for read as well as write.
Everyone else is denied, including IT Manager: seeing who else is in the tenant is
administration, not documentation.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-016.

---

## Verification

- `tests/db/migrations.test.mjs`: invitations are tenant-scoped and unique per
  pending email; acceptance without an email claim is refused; acceptance with it
  creates the profile, activates the membership and marks the invitation accepted;
  a second call accepts nothing; archiving sets a timestamp, hides the row from a
  filtered read, keeps it for audit and restores cleanly.
- `apps/api/src/modules/membership/application/membership.service.spec.ts`: the three
  rules, the add-versus-invite split, and the audit events.
- `apps/api/src/modules/archive/application/archive.service.spec.ts`: permission
  denial, archive and restore audit, 404 for another tenant.
- `apps/api/src/auth/permissions.spec.ts`: membership stays with owners and admins.
- `infrastructure/supabase/scripts/verify.mjs`: covers all twenty-six tables.
