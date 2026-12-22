# Batch 2 Preparation — Supabase Auth + BFF Session Lifecycle (incl. aal2)

**Status:** PREPARATION only — design + evidence inspection. **No authentication implemented, no production-ready auth claimed.**
**Base:** Batch 1 remediation `e0c5926` + final polish (see handoff report for final SHA/CI).
**Objective:** Prove the approved Supabase Auth + BFF browser session lifecycle, including privileged-user `aal2` enforcement, in an **isolated test environment only**.

## 1. Capability inspection (evidence, 2026-12-22)

| Check | Result |
|---|---|
| `@supabase/ssr` latest | **0.12.7** (`npm view @supabase/ssr version description`) — “Use the Supabase JavaScript library in popular server-side rendering (SSR) frameworks”, homepage `github.com/supabase/ssr` |
| `@supabase/supabase-js` latest | **2.121.0** (`npm view @supabase/supabase-js version`) |
| Isolated credentials present locally? | **No** — `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` all absent from environment; no `.env.local` / `apps/api/.env` present |

Known Supabase SSR/Auth surface to verify at implementation time (not yet proven against a real project):
- `@supabase/ssr`: `createBrowserClient` (publishable key), `createServerClient` with cookie adapter (`getAll`/`setAll`), Next.js middleware `updateSession` pattern for cookie refresh.
- MFA assurance: `supabase.auth.mfa.getAuthenticatorAssuranceLevel()` returns current/next level (`aal1`/`aal2`); access-token JWT also carries `aal` claim verifiable server-side via JWKS.
- **Gate remains:** compatibility (cookie helpers with Next 15, JWKS/aal claim shape, refresh rotation) must be proven with tests in an isolated project. Package availability ≠ proof.

## 2. Smallest testable integration (design — to implement after credentials)

1. **Web (`apps/web`):** add `@supabase/ssr`; `lib/supabase/client.ts` (browser, publishable key only, access token in memory), `lib/supabase/server.ts` (server client with httpOnly cookie adapter), `middleware.ts` (`updateSession` refresh), `app/auth/callback/route.ts` (code exchange → httpOnly cookies). No tokens in IndexedDB/`localStorage`.
2. **API (`apps/api`):** JWT verification guard (JWKS signature/`iss`/`aud`/`exp` + `aal`): `aal1` → 403 for Tenant Owner/Admin protected routes, `aal2` → allowed; fail closed on unverifiable assurance. Client flags ignored. (Pure decision function unit-tested without network; guard integration-tested against isolated project.)
3. **Proof matrix:** login+MFA enroll (Owner/Admin) → reload survives via cookie+BFF re-mint → access token absent from web storage keys → refresh rotation works → logout/revocation denies → `aal1` rejected / `aal2` accepted at API → CORS allowlist + HTTPS.

No business modules, RLS schema, Worker, or Collector in this slice.

## 3. Required environment variables (names only — never commit values, never paste secrets in chat)

Set these **locally** in gitignored `.env.local` (web) / `apps/api/.env` (api), or as GitHub Actions **secrets** with the same names for CI. Values come from an **isolated dev/test Supabase project only** (never production).

```bash
# Web + API shared project coordinates (isolated test project)
NEXT_PUBLIC_SUPABASE_URL=        # web browser/server publishable endpoint
NEXT_PUBLIC_SUPABASE_ANON_KEY=   # publishable/anon key (NOT service-role)
SUPABASE_URL=                    # api server-side same project URL
SUPABASE_ANON_KEY=               # api verification context (if needed)

# Synthetic test users in the ISOLATED project only (created by setup step 3)
TEST_OWNER_EMAIL=
TEST_OWNER_PASSWORD=
TEST_ADMIN_EMAIL=
TEST_ADMIN_PASSWORD=
```

There is intentionally **no** `SUPABASE_SERVICE_ROLE_KEY` in Batch 2 preparation (removed in remediation; privileged boundary requires separate design).

## 4. Setup instructions (isolated project)

1. Create/open a **dedicated dev/test Supabase project** (separate from any production project).
2. Enable **MFA (TOTP)** in Auth settings for that project.
3. Create synthetic users for `TEST_OWNER_*` / `TEST_ADMIN_*`; enroll TOTP MFA for each; record nothing in git/chat.
4. Copy project URL + anon/publishable key into local gitignored env files (names in §3).
5. Run the Batch 2 proof suite (to be implemented): BFF cookie lifecycle + API `aal1`/`aal2` guard tests against this project.
6. Rotate/delete synthetic users when done; never reuse these credentials for production.

## 5. Proven vs blocked

| Item | State |
|---|---|
| `@supabase/ssr` / `supabase-js` availability + versions | ✅ Inspected (npm registry, 2026-12-22) |
| Batch 1 foundation (health, contracts, CI) | ✅ Proven in Batch 1 (unrelated to auth) |
| Real BFF session lifecycle (reload/refresh/revoke) | ⛔ **Blocked** — no isolated project credentials available; not implemented by assumption |
| `aal2` enforcement proof | ⛔ **Blocked** — same; pure-logic tests can run offline once implemented, provider proof needs §4 setup |
| PostgreSQL RLS implementation | **Deferred out of Batch 2** unless test DB/role setup is independently available (per authorization) |

**Next action:** provide isolated test-project values via local env / CI secrets (names in §3), then implement §2 and execute the proof matrix. Do not paste secrets into chat or commits.
