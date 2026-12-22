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
3. **Created 3 synthetic Auth users** directly in `auth.users`/`auth.identities` (confirmed emails, `@example.com`): `enroll.mfa@`, `verified.mfa@`, `viewer@` — passwords generated for this test project only and stored **only** in the gitignored local `.env.local` (never committed/printed).
4. Left untouched: extensions (incl. public-schema `pg_trgm`/`vector` warning), storage (no buckets needed for Batch 2 auth proof), Edge Functions/branches (none).

Post-change advisors: **no criticals**; warnings remain: `extension_in_public` ×2 (pre-existing, harmless for auth proof) and `auth_leaked_password_protection` (feature off; Pro-plan feature — not a Batch 2 blocker).

## Provider proof status (honest)

| Check | Result |
|---|---|
| JWKS asymmetric (ES256) | ✅ **Proven** via public endpoint |
| `get_project_url` exact ref | ✅ Proven |
| Password sign-in for SQL-created users | ⛔ **Not proven** — GoTrue returns `invalid_credentials` across hash variants tried ($2a$ plain cost 6/10/12, $2b$ plain, $2a$/$2b$ SHA-256-hex/base64 prehash); `.test` domain gave 500 `Database error querying schema`. Manual-insert users are therefore **not** a credible sign-in path with this GoTrue version. |
| Sign-up API path | ⛔ **Blocked** — reserved domains rejected (`email_address_invalid`); valid-domain attempt hit `429 email rate limit exceeded` and did not persist a usable user. |
| MFA enrol/verify, BFF lifecycle, aal2 at API | ⛔ **Not proven** — depend on a working sign-in/session path (above). No fake proof claimed. |

**Smallest unblock (any one):** (a) PO disables email confirmation / raises email rate limit in project Auth settings, then users are created via Sign-up/Admin API; (b) PO creates the 3 synthetic users in Dashboard (Authentication UI) and confirms them; or (c) PO provides the project **secret (service-role) key via local env/CI secret only** (never chat/commit) for Admin-API user creation. After any of these, re-run §9 provider tests from the Batch 2 design doc.

## Reproducibility

- Re-run prep: drop unrelated tables if present (verify 0 rows first), recreate `techmap_api` role, recreate the 3 synthetic users (fixed UUIDs `1111…/2222…/3333…`), set local `.env.local` from `.env.example` names. Reset enrol identity between runs by deleting its MFA factor (Admin API/dashboard) once sign-in works.
- Local proof scripts used during investigation were throwaway (under the agent temp dir, not committed); results above summarize their outputs without secrets/tokens.
