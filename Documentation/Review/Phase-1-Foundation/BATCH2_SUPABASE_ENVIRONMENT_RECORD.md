# Batch 2 — Supabase Testing Environment Record

**Project (verified):** `gfcctsfgadsupekbkwfe` — `get_project_url` on the `supabase-techmap-testing` MCP connection returned exactly `https://gfcctsfgadsupekbkwfe.supabase.co` before any write. Only that scoped connection was used; no other Supabase project was queried for data or modified. No secrets/keys are recorded here (publishable key value is public-by-design and omitted anyway).

## Inventory before preparation (2026-12-22)

| Area | Finding |
|---|---|
| Public schema | 26 unrelated tables (customers, leads, campaigns, radius_*, router_*, conversations, knowledge_*, reports, audit_logs, …), **all verified 0 rows**, **RLS disabled on all 26** (critical advisor) |
| Migrations | `list_migrations` → **none recorded** (schema pre-existed outside migration history) |
| Extensions installed | `pg_trgm` (public), `vector` (public), `pgcrypto` (extensions), `uuid-ossp` (extensions), `pg_stat_statements`, `supabase_vault`, `plpgsql` |
| Auth | `auth.users` **0**, `auth.mfa_factors` 0, `auth.identities` 0; roles `anon`/`authenticated` `NOBYPASSRLS`, `service_role` `BYPASSRLS`; no `techmap_api` role; no RLS policies anywhere |
| Storage | **0 buckets** |
| Edge Functions / Branches | none / none |
| Advisors | critical `rls_disabled_in_public` (26 tables); warning `extension_in_public` ×2 |
| Signing keys (public JWKS) | `GET /auth/v1/.well-known/jwks.json` → **1 EC P-256 key, `alg=ES256`** (asymmetric gate satisfied; no symmetric secret needed) |
| Publishable keys | legacy `anon` + `default` publishable present (values not recorded) |

Comparison vs Batch 2 design: project was **not** a clean TechMap env — it held an unrelated empty schema with critical RLS exposure and no TechMap identities/roles. Auth service itself was reachable (JWKS/public keys), with caveats in “Provider proof status” below.

## Changes made (authorized destructive prep, in-scope only)

1. **Dropped all 26 unrelated public tables** (`DROP TABLE … CASCADE`, verified 0 rows first). Public schema now empty; critical RLS-disabled advisor cleared on re-check.
2. **Created DB role** `techmap_api LOGIN NOBYPASSRLS` + `GRANT authenticated TO techmap_api` (approved downgrade pattern; no ownership, no BYPASSRLS, no superuser).
3. **Created 3 synthetic Auth users** directly in `auth.users`/`auth.identities` (confirmed emails, `@example.com`): `enroll.mfa@`, `verified.mfa@`, `viewer@` — passwords generated for this test project only and stored **only** in the gitignored local `.env.local` (never committed/printed). **Correction (2026-12-22 follow-up): this direct-insert method is superseded — see “Identity repair status” below. Do not repeat it.**
4. Left untouched: extensions (incl. public-schema `pg_trgm`/`vector` warning), storage (no buckets needed for Batch 2 auth proof), Edge Functions/branches (none).

Post-change advisors: **no criticals**; warnings remain: `extension_in_public` ×2 (pre-existing, harmless for auth proof) and `auth_leaked_password_protection` (feature off; Pro-plan feature — not a Batch 2 blocker).

## Identity repair status (corrected method — pending secret key)

- The 3 direct-insert users above are **not sign-inable** (evidence in next section) and must be **replaced via supported Auth Admin API**: `auth.admin.deleteUser()` for the exact existing IDs (`11111111-…`, `22222222-…`, `33333333-…`), then `auth.admin.createUser({email, password, email_confirm:true})` per identity, from a trusted server-side local script only. Passwords stay in gitignored local env (names: `TEST_MFA_ENROLL_*`, `TEST_MFA_VERIFIED_*`, `TEST_VIEWER_*`); MFA states to reach: enroll = no factor, verified = factor enrolled+verified through a real session, viewer = no factor. No SQL factor/AAL fabrication.
- **Blocker:** no valid secret key for **this** project is available locally. The machine-global `SUPABASE_SERVICE_ROLE_KEY` present in the shell env is an `sb_secret_…` key for a *different* project (Admin API returned `401 Invalid API key` against this project — value never printed). Remediation: PO places this project's secret key in the gitignored local `.env.local` as `SUPABASE_SERVICE_ROLE_KEY=…` (or creates/confirms the users via Dashboard → Authentication → Users). **Do not paste it in chat/commits.** No project-wide Auth settings were changed.
- `techmap_api` role verified: `LOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, member of `authenticated` only, owns 0 public tables. Now reproducible: migration `infrastructure/supabase/migrations/20261222110256_techmap_api_role.sql` applied via MCP (history version `20261222110256`, idempotent role+membership only; no password invented, no tables/policies).
- **Earlier `DROP … CASCADE` dependency note:** the 26 dropped tables had no recorded migration history and 0 rows (verified before drop). Pre-drop inventory listed tables only; dependent views/functions were not separately inventoried, so any such dependents would have been removed by the cascade — no surviving evidence either way; nothing is invented here. Extensions were left installed.

## Provider proof status (honest)

| Check | Result |
|---|---|
| JWKS asymmetric (ES256) | ✅ **Proven** via public endpoint |
| `get_project_url` exact ref | ✅ Proven |
| Password sign-in for SQL-created users | **Not proven — method abandoned** (see Identity repair status): GoTrue returns `invalid_credentials` across hash variants tried ($2a$ plain cost 6/10/12, $2b$ plain, $2a$/$2b$ SHA-256 hex/base64 prehash; hashes verified correct inside SQL via `crypt()`); `.test` domain gave 500 `Database error querying schema`. Manual-insert users are therefore **not** a credible sign-in path with this GoTrue version, and no further hash variants will be tried. |
| Sign-up API path | ⛔ **Blocked** — reserved domains rejected (`email_address_invalid`); valid-domain attempt hit `429 email rate limit exceeded` and did not persist a usable user. |
| MFA enrol/verify, BFF lifecycle, aal2 at API | ⛔ **Not proven** — depend on a working sign-in/session path (above). No fake proof claimed. |

**Smallest unblock (any one):** (a) PO places this project's secret key in the gitignored local `.env.local` (`SUPABASE_SERVICE_ROLE_KEY=…`, never chat/commit), then identities are repaired via Admin API as above; **or** (b) PO creates/confirms the 3 synthetic users in Dashboard (Authentication → Users) with the passwords already in local `.env.local`. Email-confirmation/rate-limit project settings remain **unchanged** by this repair. Then re-run the §9 provider tests from the Batch 2 design doc.

## Reproducibility

- Re-run prep: drop unrelated tables if present (verify 0 rows first), recreate `techmap_api` role, recreate the 3 synthetic users (fixed UUIDs `1111…/2222…/3333…`), set local `.env.local` from `.env.example` names. Reset enrol identity between runs by deleting its MFA factor (Admin API/dashboard) once sign-in works.
- Local proof scripts used during investigation were throwaway (under the agent temp dir, not committed); results above summarize their outputs without secrets/tokens.
