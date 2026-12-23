# ADR — Batch 4 Authentication and BFF

**Product:** TechMap by Compu Mob
**Status:** Implemented in this batch, pending live provider proof
**Date:** 23 December 2026
**Base design:** `BATCH2_SUPABASE_AUTH_BFF_PREPARATION.md` (unchanged in intent)
**Decision owner:** D-02 (session lifetime and recovery) is a Product Owner decision; everything else here is engineering within D-22.

---

## 1. What the approved design said, and what changed

The Batch 2 design is implemented as written: BFF-owned session, memory-only access
token, refresh token in an `HttpOnly` cookie, API verification against the project
JWKS, `aal2` required for Tenant Owner and Tenant Admin, no Supabase key in the
browser, no service-role key in ordinary configuration.

Five things differ, each for a reason recorded here.

### 1.1 Cookie lifetime now has a value (D-02)

The design deliberately asserted no `Max-Age` because no session policy existed.
D-02 now sets the session lifetime at 8 hours, so the refresh cookie is issued with
`Max-Age=28800`. Supabase's own session and refresh-token expiry must be at least as
long, or a refresh will fail before the cookie expires; the BFF fails closed in that
case (`SESSION_EXPIRED`, cookie cleared), so the mismatch degrades to a re-login
rather than to a stale session.

### 1.2 The API mints the RLS claims, it does not forward them

A Supabase access token carries `sub`, `role`, `aal`, `session_id`, `email` and
`is_anonymous`. It never carries `tenant_id`. The RLS policies read
`request.jwt.claims ->> 'tenant_id'`, so the API builds that object itself: `sub` and
`aal` from the verified token, `tenant_id` from the membership row it just
authorised. Forwarding the token's claims would produce a permanently empty tenant
context, and trusting a client-supplied tenant id is forbidden by
`04-DATA_MODEL.md` invariant 10.

### 1.3 One new migration: a user may read their own memberships

`GET /api/v1/me` is the bootstrap call: it runs with an `aal1` token before any
tenant exists. With the foundation policies alone, `tenant_memberships` is readable
only under a tenant claim, so that call returned zero rows for every user and nobody
could ever discover their tenant. Migration `20261223110000_membership_self_read`
adds a policy exposing exactly `user_id = current_user_id()`. It grants no cross-tenant
visibility: the policy cannot widen to another user's rows.

### 1.4 Signup was missing from the design

The endpoint table in the design has login, token, MFA, logout and callback, but no
signup. `POST /auth/signup` is added, and it reports
`confirmation_required` rather than pretending a session exists when the project
requires email confirmation.

### 1.5 The client-side refresh coordination is not built

Design §3.1 specifies Web Locks plus BroadcastChannel so concurrent tabs present the
refresh token once. There is no client application yet, so that coordination belongs
with the first UI slice. Until then, only `/auth/token` refreshes and each response
rotates the cookie; concurrent tabs can still race, and the design's fail-closed
outcome (re-login) applies. This is a real gap, stated rather than hidden. The
server-side distributed lock the design left open remains open.

## 2. Recovery

D-02 requires recovery by all available methods with email first, and phone once an
SMS provider exists. Supabase Auth's own recovery flow covers email; wiring it to a
BFF endpoint, and the phone step, are not in this batch and are not claimed.

## 3. What is proven, and what is not

Proven in CI without a provider:

- `AuthGuard`: missing header, non-Bearer scheme, empty token, refused token, and the
  accepted path all behave as specified (`auth.guard.spec.ts`).
- MFA policy: owner and admin are privileged, the five working roles are not, an
  unknown role fails closed, and `aal1` produces `MFA_REQUIRED`
  (`mfa.policy.spec.ts`).
- Membership read uses only the subject context, never a tenant claim
  (`membership.repository.spec.ts`).
- End to end through the real Nest pipeline: `/api/v1/me` returns 401 in the
  documented envelope without a token, 401 with a refused token, and fails closed
  with 503 when no database is configured (`auth.e2e-spec.ts`).
- The migrations, including the new policy, apply and roll back on real PostgreSQL
  and the negative RLS cases still deny (`tests/db/migrations.test.mjs`, 9 tests).

Not proven here, and requiring the live project:

- A real login, refresh rotation and logout through the BFF
  (`tests/integration/auth-bff.mjs`, opt-in, skipped without secrets).
- Provider MFA enrolment and the `aal2` step-up against real GoTrue.
- Refresh reuse detection, and Supabase's session expiry settings.

## 4. Residual risks

- No rate limiting on `/auth/login` or `/auth/signup`; brute-force protection is the
  provider's responsibility today and should be confirmed in the project settings.
- CSRF relies on the `Origin` check, `Sec-Fetch-Site` and a custom header, per the
  design. There is no double-submit token.
- The API trusts the `aal` claim for MFA. Supabase sets it, and the token is
  signature-verified, so this is as strong as the provider's factor enforcement.
