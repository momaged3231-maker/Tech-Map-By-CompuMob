# Phase 1 Foundation Engineering Readiness Proposal

**Date:** 2026-12-21  
**Repository:** `momaged3231-maker/Tech-Map-By-CompuMob`  
**Branch:** `master` (starting point: `74dc696`)  
**Status:** PROPOSAL — AWAITING FINAL PRODUCT OWNER DIRECTORY STRUCTURE APPROVAL. Engineering proposal / readiness package only — not implementation. No scaffold, no packages, no migrations, no deploy, no production access.

## 1. Objective and constraints

This document prepares the engineering blueprint required to begin Phase 1 Foundation implementation after Product Owner approval.

### Fixed constraints (do not reopen)
- **P1 (provisionally approved Pilot stack):** Recommended Pilot stack is provisionally approved as a whole: Next.js + TypeScript; server-side modular monolith; Supabase PostgreSQL/Auth/Storage; PostgreSQL RLS + server-side authorization; PWA + IndexedDB durable outbox (planned offline architecture); Vercel/Supabase for Pilot (not final Production hosting approval); Vitest, Playwright, PostgreSQL integration tests, GitHub Actions. **Supabase Auth provider selection remains subject to implementation-time technical confirmation** (MFA/assurance capability must be verified in configuration and tests); this does not reopen or unapprove P1.
- **P2:** Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, Auditor only; cannot assign/revoke Tenant Admin or Tenant Owner; cannot self-promote; Tenant Owner controls Tenant Admin assignments.
- **P3:** IT Manager cannot invite/revoke memberships or assign/change roles.
- **P4:** Sole Owner Recovery approved as controlled Platform Operator process; no automatic ownership change merely because support was contacted; engineering workflow details must be defined before enabling the feature. Feature may remain disabled.
- **P5:** Unauthenticated identifier = BOTH raw identifier and salted hash with approved safeguards (encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention/deletion policy before Production).
- **P6:** D-26 spec accepted with required corrections (applied in `93af939`) as constrained Foundation/Phase 1 security baseline. Not blanket approval of every optional feature or unresolved Production value.
- **Default deny:** unspecified permissions remain denied (D-03).
- **Disabled unless approved workflows exist:** emergency access, support access, audit export, IP/UA collection.
- **No implementation in this task:** no app scaffold/directories, no package install, no schema/migration creation, no production access, no deployment.
- - **Baseline docs:** original 16 baseline documents (`Documentation/00-README.md` through `Documentation/15-GLOSSARY.md`) unchanged.

## 2. Proposed monorepo directory structure (PROPOSAL — requires PO approval)

> This is a proposal only. Do not create these directories until Product Owner approves the structure.

```text
Tech-Map-By-CompuMob/
  Documentation/                         # Existing baseline + review/decision artifacts (unchanged process)
    00-README.md ... 15-GLOSSARY.md      # Original baseline (no modification)
    Review/
      Decision-Workshop/                 # Existing Phase 0 decisions/gates
      Phase-1-Foundation/                # This readiness package
  app/                                   # Next.js App Router entrypoints (UI routes/layouts only)
    (public)/                            # Unauthenticated routes (login, recovery entrypoints)
    (app)/                               # Authenticated app shell
      layout.tsx                         # Server-side auth/tenant context gate
      dashboard/
      tenants/                           # Tenant-admin scoped screens (future phases)
      admin/                             # Platform-operator scoped screens (disabled features gated; no implicit tenant data access)
    api/                                 # Route handlers ONLY as thin transport adapters
      auth/                              # Auth callbacks/session endpoints as needed
      internal/                          # Internal API adapters (no public API promise per D-22)
      health/
  src/
    core/                                # Cross-cutting foundations (no business-module imports upward)
      config/                            # Typed env loading/validation (server-only)
      auth/                              # Session principal resolution, MFA enforcement, auth helpers
      tenancy/                           # Trusted immutable TenantContext resolution from identity + active membership
      authorization/                     # Permission matrix, role checks, default-deny policy engine (no tenancy imports)
      request-context/                   # Request/application orchestration: builds principal + TenantContext + permission guard
      audit/                             # Append-only audit event writer, event catalog, redaction
      db/                                # Supabase/Postgres client factories (server/service/admin boundaries)
      storage/                           # Private storage access helpers, signed URL policy
      errors/                            # Typed errors, safe error mapping
      logging/                           # Structured logs, correlation IDs, redaction
      validation/                        # Shared Zod/validation primitives
      types/                             # Shared domain types/enums
    modules/                             # Business modules (modular monolith boundaries)
      identity-tenancy/                  # Tenant, membership, invitation, role assignment use-cases
        domain/                          # Entities/rules (pure)
        application/                     # Use-cases/services (server-side)
        infrastructure/                  # DB/storage adapters, queries
        contracts/                       # DTOs/schemas for module boundary
      audit/                             # Audit read models/export contracts (export disabled by default)
      customers-projects-sites/           # Phase 2 (placeholder boundary only; no impl now)
      assets-network/                    # Phase 3/4
      drawings/                          # Phase 5
      operations-work-orders/            # Phase 5
      offline-sync/                      # Phase 6 outbox/sync domain (architecture only now)
      discovery/                         # Future boundary only; no collector impl
    interfaces/
      http/                              # Request parsing, response mapping, authn/z middleware wrappers
      jobs/                              # Background job handlers (future; tenant-context required)
  supabase/
    migrations/                          # CANONICAL executable source: schema + RLS policies + grants (SQL, versioned, reviewed)
    policies/                            # Documentation/review artifacts ONLY (human-readable snapshots/notes); NOT executable, NOT a competing source
    seed/                                # Dev/test seed only (synthetic, no production data)
    tests/                               # SQL/RLS/pgTAP or integration SQL assertions (if adopted)
    config.toml                          # Supabase local config (when scaffold approved)
  tests/
    unit/                                # Pure domain/validation/audit-redaction tests
    integration/
      db/                                # Real Postgres/Supabase constraints, RLS, audit immutability
      api/                               # API authz/tenant/membership/negative tests
      storage/                           # Storage isolation/signed URL tests
    e2e/                                 # Playwright journeys
    fixtures/                            # Synthetic tenants/users/assets/files
    helpers/                             # Test clients, auth helpers, DB reset/seed helpers
  scripts/                               # Dev/CI scripts (migration check, test setup, lint helpers)
  public/                                # Static assets, PWA manifest/icons
  .github/workflows/                     # CI pipelines (no production deploy without approval)
  docs-ops/ (optional)                   # Runbooks/evidence templates if not kept in Documentation/
```

### 2.1 Directory responsibilities and dependency boundaries

| Directory | Responsibility | Allowed dependencies | Forbidden |
|---|---|---|---|
| `app/` | Next.js routes/layouts/screens; server components call server-side use-cases | `src/core/*`, `src/modules/*/application`, `src/interfaces/http` | Direct DB creds in client components; business rules in UI; bypassing use-cases |
| `src/core/config` | Typed env parsing, secret names, runtime guards | Node/runtime libs only | Importing business modules |
| `src/core/auth` | Resolve authenticated principal/session; MFA enforcement checks; session revocation hooks | config, db, logging, audit | Tenant business logic; UI |
| `src/core/tenancy` | Resolve trusted immutable `TenantContext` from authenticated identity + active membership; enforce one-tenant Pilot policy while keeping `tenant_memberships` model | auth, db, types, audit (optional) | Trusting client-supplied tenant ID; importing authorization |
| `src/core/authorization` | Default-deny permission checks; role matrix (P2/P3/D-03) consumes resolved principal + `TenantContext` | types only (pure policy) | Direct UI concerns; DB writes; importing tenancy; importing db |
| `src/core/request-context` | Request/application orchestration boundary: resolve principal, resolve TenantContext, evaluate authorization, expose request-scoped context | auth, tenancy, authorization, logging | Business rules; direct SQL; client exposure |
| `src/core/audit` | Append-only audit event creation/redaction/catalog; no secrets | db, types, logging | Update/delete audit events; logging secrets |
| `src/core/db` | Client factories: browser anon, server user-context (JWT-preserving, RLS applies), server service-role (exceptional, server-only, isolated) | config | Service-role exposure to client/browser; service-role for ordinary user requests |
| `src/core/storage` | Private bucket/object access; server-authorized signed URL issuance; tenant/path ownership validation | db, request-context/authorization, config, audit | Public bucket defaults; client-side privileged keys; issuing URL without server authz |
| `src/modules/*/domain` | Pure business rules/entities | core/types/validation | DB/network/framework imports |
| `src/modules/*/application` | Use-cases orchestrating authz, tenancy, validation, audit, persistence | core/*, module domain/infrastructure/contracts | Next.js request objects; UI |
| `src/modules/*/infrastructure` | SQL/Supabase queries, mappings | core/db, domain/contracts | Authorization decisions (must be in app/core authz) |
| `src/modules/*/contracts` | DTOs/schemas for boundaries | core/types/validation | Infrastructure details |
| `supabase/migrations` | Versioned schema changes | SQL only | Manual prod edits; mutable applied migrations |
| `supabase/policies` | Optional non-executable review artifacts (policy notes/snapshots). Canonical executable RLS source is `supabase/migrations/` | Documentation only | Becoming an independent/competing executable policy source; manual dashboard drift |
| `tests/*` | Automated evidence | app/src/test helpers | Production credentials/data |

### 2.2 Dependency rules (enforced in CI when scaffolded)
- `app -> interfaces/application/core` only; no `app -> infrastructure` directly.
- `core -> core` (acyclic, limited); `core` must not import `modules`.
- **No circular dependencies.** Corrected graph for identity/tenant/authz:
  - `core/auth` -> `core/db`, `core/config`, `core/audit` (resolves authenticated principal / MFA assurance)
  - `core/tenancy` -> `core/auth` (principal), `core/db`, `core/types` (resolves trusted immutable `TenantContext` from active membership)
  - `core/authorization` -> `core/types` only (pure permission evaluation; consumes principal + TenantContext as inputs)
  - `core/request-context` -> `core/auth`, `core/tenancy`, `core/authorization` (orchestration boundary; builds request context; no reverse imports)
  - `modules/*/application` -> `core/request-context`/core services (use-cases call orchestration, not tenancy<->authorization directly)
- **Forbidden:** `tenancy -> authorization`, `authorization -> tenancy`, `authorization -> db`, any core cycle.
- `modules -> core + own domain/contracts`; cross-module calls only via explicit application contracts/services.
- `domain` is pure (no DB/HTTP/storage SDK).
- `infrastructure` has no authorization logic.
- Service-role/admin DB client allowed only in server-only controlled boundary with explicit justification; never imported by client components; never used for ordinary user requests.

### 2.3 Meaningful alternatives / trade-offs

| Area | Proposed | Alternative | Trade-off | Recommendation |
|---|---|---|---|---|
| App location | `app/` at repo root (Next.js convention) with `src/` for domain code | `src/app/` | Root `app/` is simplest for Next.js; `src/app/` also fine. Either acceptable. | **Recommend `app/` at root + `src/` for core/modules** for clear separation. |
| API shape | Route handlers as thin adapters + server actions/use-cases internally | Route handlers only | Server actions reduce boilerplate but need careful CSRF/auth boundaries; route handlers are explicit for API-like calls. | Use server actions for UI mutations only when authz/audit/idempotency wrappers are standardized; keep route handlers for explicit internal endpoints. |
| Supabase client boundaries | Three explicit clients: browser anon, server user-context, server service-role (isolated) | Single client pattern | Single client risks privilege leakage. | Three-boundary model required. |
| RLS management | Reviewed SQL migrations as the single canonical executable source; `supabase/policies/` docs/review only | Dashboard-only policy edits / dual executable sources | Dashboard edits drift and are unauditable; dual sources conflict. | Migration-controlled SQL only (canonical). |
| Test DB | Supabase local/Postgres test container with migrations applied | Shared remote dev DB | Shared DB causes flaky tests and data risk. | Isolated local/CI DB only. |
| Offline outbox | IndexedDB outbox + server idempotency ledger (P1) | LocalStorage queue | LocalStorage is fragile/unsafe for structured data. | IndexedDB only for outbox metadata. |

### 2.4 Supabase service-role security boundary (controlled)

**Normal user operations** use the server user-context client that preserves the authenticated user's JWT/session context so PostgreSQL RLS applies. This is the default path for tenant-scoped reads/writes.

**Service-role access is exceptional and server-only.** The service-role key bypasses RLS capabilities and therefore **must not be treated as RLS-protected**. It is never exposed to browser/client code and never used as a shortcut for ordinary user requests.

A controlled service-role execution boundary is required for any privileged operation:

| Control | Requirement |
|---|---|
| Actor identity | Verified authenticated actor (user or Platform Operator) resolved server-side before action |
| Operation authorization | Explicit permission/policy check for the specific privileged operation |
| Tenant/resource scope | Explicit tenant_id/resource IDs required; no unscoped tenant data access |
| Input validation | Validate command payload/schema before execution |
| Audit event | Append-only audit event for sensitive privileged operations (success/failure/denied) |
| Scope limit | Operation limited to minimum required data/action; no broad table reads "for convenience" |
| No client exposure | Service-role key only in server runtime secrets; never imported by client components |
| No ordinary bypass | Ordinary user CRUD/authz flows must use user-context client + RLS + server authz |

**Testing:**
- Static/code review: service-role key not referenced in client bundles/components.
- Runtime/integration: ordinary endpoints function with user-context client; no endpoint requires service-role for normal tenant user flow.
- Negative tests: privileged boundary rejects missing actor identity, missing tenant/resource scope, unauthorized actor, and unscoped operation.
- Audit tests: sensitive privileged operations emit audit events with allowed metadata (no secrets).
- DB tests: RLS covers user-context paths; service-role paths have explicit application-layer scope checks (RLS is not relied on for service-role).

### 2.5 Platform Operator separation

- **Tenant Administration** (Tenant Owner/Admin and other tenant roles) is tenant-scoped RBAC per D-03/P2/P3 and default deny.
- **Compu Mob Platform Operations** is a separate operational boundary, not a tenant RBAC role and not assignable by tenant roles.
- Platform Operator has **no standing access to tenant data**.
- No privileged route may implicitly grant tenant data access. Any future support-access route must be disabled by default until the approved workflow is fully implemented.
- Any exceptional access must follow D-26/P6 constraints: explicit approval (Tenant Owner OR Tenant Admin for ordinary support access per resolved policy), purpose, scope, time limit, audit logging, mandatory notifications, and no standing access. Emergency access remains disabled unless explicitly approved/enabled per D26-A3 conditions.
- Support access, emergency access, audit export implementation, and IP/UA collection remain **disabled** unless required workflows/approvals exist.

### 2.6 RLS source of truth

- **Canonical executable source:** reviewed, version-controlled SQL migrations in `supabase/migrations/`.
- `supabase/policies/` is optional documentation/review material only (non-executable). It must not become an independent competing source of executable policies.
- Dashboard/manual policy edits are prohibited except emergency break-glass with documented reconciliation back into migrations (ops policy); normal flow is migration-only.
- Validation must cover: tables, views, functions/RPC, joins/related-table access, grants/privileged execution paths, and missing tenant context.
- RLS is defense in depth for user-context database access. RLS is **not** claimed as protection for service-role operations.

## 3. Phase 1 vertical-slice implementation plan

Phase 1 scope is **Foundation**: identity/tenancy/membership/RBAC/RLS/audit baseline + private storage boundary + CI evidence. No feature-module business CRUD beyond what is needed to prove the foundation.

### Step 1 — Development/test environment and CI baseline
- **Dependencies:** PO approval of directory structure; P1 provisional stack acknowledged.
- **Work:** scaffold app (after approval), env validation, Supabase local/test project config, migration pipeline, lint/typecheck/test scripts, GitHub Actions.
- **Acceptance criteria:** clean install/build on CI; env schema validates required vars; no production secrets; migrations apply on empty test DB.
- **Test evidence:** CI run log, `lint/typecheck/build` pass, migration apply log.
- **Exit gate:** reproducible local + CI green baseline.

### Step 2 — Managed authentication and mandatory MFA
- **Dependencies:** Step 1; Supabase Auth project/config; MFA configuration.
- **Work:** auth callback/session handling, server-side principal resolution, mandatory MFA enrollment/challenge enforcement for Tenant Owner/Admin, logout/session revocation.
- **Acceptance criteria:** Tenant Owner/Admin cannot access protected tenant app without MFA satisfied; unauthenticated requests denied; no secrets in logs/local storage.
- **Test evidence:** integration/E2E MFA enforcement tests; negative bypass tests; audit events for auth outcomes (per P6 baseline).
- **Exit gate:** MFA evidence for Owner/Admin + session/auth tests green.

### Step 3 — Tenant and membership foundation
- **Dependencies:** Step 2.
- **Work:** `tenants`, `users` profile link, `tenant_memberships` schema; Pilot one-tenant-per-user policy enforcement; Platform Operator tenant provisioning flow (internal/admin only); active/suspended/deactivated membership states.
- **Acceptance criteria:** membership required for tenant access; suspended/deactivated/inactive membership denied; Pilot one-user-one-tenant policy enforced; future-extensible `UNIQUE(tenant_id,user_id)` (no permanent global unique user constraint).
- **Test evidence:** DB constraint tests; API membership tests; provisioning audit events.
- **Exit gate:** tenant/membership invariants and tests pass.

### Step 4 — Role assignment and server-side authorization
- **Dependencies:** Step 3.
- **Work:** role model (Owner/Admin/IT Manager/Engineer/Technician/Viewer/Auditor/Platform Operator boundary), permission matrix implementation, default-deny checks in use-cases/API adapters.
- **Acceptance criteria:** P2/P3/D-03 rules enforced server-side; Tenant Admin cannot assign Admin/Owner or self-promote; IT Manager cannot manage memberships/roles; unspecified permissions denied.
- **Test evidence:** role-matrix integration tests; negative privilege-escalation tests.
- **Exit gate:** authorization matrix tests green.

### Step 5 — PostgreSQL RLS and tenant isolation
- **Dependencies:** Steps 3-4.
- **Work:** RLS enabled on tenant-scoped tables; policies for select/insert/update/delete by tenant membership/role; service-role boundaries documented; no direct privileged key in client.
- **Acceptance criteria:** cross-tenant reads/writes blocked by RLS and by API; missing/invalid tenant context denied.
- **Test evidence:** DB-level RLS tests; API cross-tenant tests; storage policy tests (Step 7).
- **Exit gate:** tenant-isolation suite green.

### Step 6 — Append-only audit baseline (D-26 aligned)
- **Dependencies:** Steps 2-5.
- **Work:** audit event schema/table, append-only controls, controlled insert path, event catalog for implemented Phase 1 actions (auth, membership/role changes, tenant lifecycle/support-access attempts if any endpoint exists), redaction, P5 identifier handling, IP/UA NOT COLLECTED.
- **Acceptance criteria:** required events emitted; no secrets/OTP/token/cookie/auth header logged; tenant-role UPDATE/DELETE on audit table denied; audit rows immutable via app API.
- **Test evidence:** DB privilege tests, audit event integration tests, redaction tests.
- **Exit gate:** audit baseline tests green; D-26 open/conditional items remain disabled/unimplemented as required.

### Step 7 — Private storage and tenant-scoped file access
- **Dependencies:** Steps 3-5.
- **Work:** private buckets, tenant-scoped object path convention, server-mediated signed URL issuance, metadata validation.
- **Acceptance criteria:** no public bucket; cross-tenant object access denied; signed URLs short-lived and authorized.
- **Test evidence:** storage integration tests (read/write/list/URL issuance).
- **Exit gate:** storage isolation tests green.

### Step 8 — Initial automated verification and security evidence
- **Dependencies:** Steps 1-7.
- **Work:** consolidate CI jobs, evidence artifacts, negative-test suite, release gate checklist for Foundation.
- **Acceptance criteria:** all required checks pass in CI; evidence package captured (commit SHA, env, commands, results, logs).
- **Test evidence:** CI run, test reports, migration/RLS proof.
- **Exit gate:** Foundation gate ready for PO/engineering review.

## 4. Mandatory MFA verification plan

### Policy (approved)
Tenant Owner and Tenant Admin must not be able to operate without mandatory MFA. Provider capability alone is not evidence of compliance.

### Required provider configuration (implementation-time checklist)
- Supabase Auth project MFA enabled for supported factor(s) chosen during implementation (TOTP/WebAuthn as supported; exact factor choice is implementation detail, must satisfy mandatory MFA). Supabase Auth provider selection remains subject to implementation-time technical confirmation.
- Tenant Owner/Admin roles flagged in app-level policy and enforced server-side.
- No bypass role, no "remember device" bypass unless explicitly approved later (none approved now).
- Protected access for Tenant Owner/Admin requires a server-verifiable authenticated session that proves the required MFA assurance.
  - **`aal1` is insufficient** for Tenant Owner/Admin protected access.
  - **`aal2` is required** for Tenant Owner/Admin protected access.
  - The server must validate the authenticated session's assurance using a trusted server-side Supabase Auth mechanism or a verified JWT claim.
  - **Client-controlled assurance flags are forbidden.**
  - **Fail closed** when assurance cannot be verified.
- Recovery/reset flows must not result in MFA-less privileged session.

### Enrollment and challenge flows
- **Enrollment:** on first privileged access (or admin-forced setup), Owner/Admin is directed to MFA enrollment before protected app access.
- **Challenge:** each login/session requiring auth for Owner/Admin requires MFA challenge completion.
- **Protected sessions:** server-side middleware/use-case guard checks authenticated + MFA-satisfied + active membership + authorized role.

### Enforcement points
- Login callback/session issuance and server-side session validation.
- Server-side route protection (`app/(app)` layout/server guard).
- API/route handler/service-layer authorization.
- Sensitive admin actions (role/membership/tenant settings) re-verify active privileged session and required MFA assurance.
- The server must **fail closed** if the authenticated session does not prove the required MFA assurance for Tenant Owner/Admin (`aal2` required; `aal1` insufficient).
- Mandatory MFA does **not** mean a fresh MFA challenge on every API request; it means access is denied unless the current server-verified session satisfies the required MFA assurance (`aal2`).

### Recovery and session revocation considerations (no unapproved numeric policies)
- Password recovery does not bypass MFA for Owner/Admin.
- Session revocation on role downgrade/removal/suspension/deactivation.
- Lost-factor recovery workflow: **OPEN/needs PO-approved operational policy before enablement**; until then do not implement self-service MFA bypass.
- Session lifetime/refresh numeric values: **OPEN** (do not invent).
- No numeric challenge frequency/timeout policy is invented here; implementation uses provider-supported session/assurance semantics and fail-closed server checks.

### Tests proving enforcement
| ID | Test | Expected |
|---|---|---|
| MFA-01 | Owner login with password only (`aal1`) | Access to protected app denied; MFA challenge/enrollment required |
| MFA-02 | Admin login with password only (`aal1`) | Denied until MFA satisfied (`aal2` required) |
| MFA-03 | Owner completes MFA (server-verified `aal2` assurance satisfied) | Access granted |
| MFA-04 | Admin completes MFA (server-verified `aal2`) | Access granted |
| MFA-05 | Session without required MFA assurance (`aal1` / unverifiable) used on protected route/API | 401/403 denied (fail closed) |
| MFA-06 | Role downgraded from Admin to non-privileged | privileged session invalidated/rechecked per policy |
| MFA-07 | Recovery flow attempts privileged access | MFA still required |
| MFA-08 | Non-Owner/Admin user (if MFA not mandated by PO) | follows approved policy only; no accidental bypass for Owner/Admin |

### Negative bypass tests
- Direct API call with valid password-auth session but no required MFA assurance (`aal1`).
- Replay old pre-MFA session after MFA policy enforced.
- Tampered client flag/claim/cookie indicating MFA completed.
- Attempt to access admin route by role only without server-verified MFA assurance.
- Disable MFA factor then access protected action (must be blocked/re-enrolled).
- Refresh/session continuation path that loses required assurance must fail closed for Owner/Admin protected access.

## 5. Tenant isolation verification strategy

All tests use isolated dev/test DB and synthetic data. Never Production data.

### 5.1 Database / RLS matrix

| ID | Scope | Test | Expected |
|---|---|---|---|
| DB-RLS-01 | Every tenant-scoped table | Enumerate tables with tenant_id/tenant ownership path; assert RLS enabled and forced where applicable | No tenant-scoped table without RLS/policy |
| DB-RLS-02 | SELECT | User A (tenant A) selects tenant B rows by direct query | 0 rows / denied |
| DB-RLS-03 | INSERT | User A inserts row with tenant_id=B | denied / constraint fail |
| DB-RLS-04 | UPDATE | User A updates tenant B row | 0 rows affected / denied |
| DB-RLS-05 | DELETE | User A deletes tenant B row | 0 rows affected / denied |
| DB-RLS-06 | Missing context | Query with no authenticated tenant context | denied/no rows |
| DB-RLS-07 | Invalid membership | Auth user with no active membership | denied/no rows |
| DB-RLS-08 | Suspended/deactivated | Membership inactive/suspended/deactivated | denied |
| DB-RLS-09 | Service-role boundary | Service-role key used only in controlled server-only boundary; never exposed to client; never used for ordinary user requests; no unscoped tenant access | static/code review + runtime tests (see 2.4) |
| DB-RLS-10 | Privileged paths | Privileged service-role operations require verified actor identity, explicit operation authorization, explicit tenant/resource scope, input validation, and audit event; unscoped access denied | only allowed scoped operation succeeds; unscoped attempt denied/audited |
| DB-RLS-11 | Cross-tenant join leakage | Join/query via related table cannot return other tenant data | no rows |
| DB-RLS-12 | Audit immutability | Tenant-role UPDATE/DELETE on audit_events | denied |

### 5.2 API / service matrix

| ID | Scope | Test | Expected |
|---|---|---|---|
| API-ISO-01 | Authz source | Request omits tenant_id; server derives from trusted context | success only for own tenant |
| API-ISO-02 | Client-supplied tenant | Client sends other tenant_id in body/query | ignored/rejected; no cross-tenant effect |
| API-ISO-03 | ID substitution | User A uses tenant B resource UUID | 404/403; no data leak |
| API-ISO-04 | Membership check | Every protected endpoint requires active membership | 401/403 when missing |
| API-ISO-05 | Role escalation | Technician/Viewer calls admin endpoint | 403 |
| API-ISO-06 | P2 enforcement | Tenant Admin assigns Tenant Admin/Owner | denied |
| API-ISO-07 | P3 enforcement | IT Manager invites/changes roles | denied |
| API-ISO-08 | Self-promotion | Tenant Admin self-promotes to Owner | denied |
| API-ISO-09 | Cross-tenant export/report | Request export/report for other tenant | denied |
| API-ISO-10 | Unauthenticated | No session | 401 |
| API-ISO-11 | Default deny | Unspecified permission endpoint/action | 403 |

### 5.3 Storage matrix

**Signed URL model (corrected):** the server authorizes the requesting user, active membership, tenant scope, object ownership/path, and requested operation **before issuing** a signed URL. An already-issued signed URL is a bearer capability for the authorized object/operation until expiry/revocation model (as supported) — it does **not** revalidate end-user identity on every download. Therefore tests must distinguish authorization-to-issue from URL-use/expiry/leakage.

| ID | Scope | Test | Expected |
|---|---|---|---|
| ST-ISO-01 | Private bucket | Anonymous/public read (no signed URL) | denied |
| ST-ISO-02 | Cross-tenant read | Tenant A requests tenant B object through app/API | denied; no signed URL issued |
| ST-ISO-03 | Cross-tenant write | Tenant A uploads to tenant B path/prefix | denied |
| ST-ISO-04 | Issue authorization | Unauthorized user/role/tenant requests signed URL issuance for object | denied; no URL issued |
| ST-ISO-05 | Valid issuance | Authorized user requests signed URL for own-tenant object | URL issued only after server-side authz + tenant/path ownership checks |
| ST-ISO-06 | URL expiry | Use an already-issued signed URL after expiry | denied/expired |
| ST-ISO-07 | Path ownership validation | Object key/prefix not mapped to authorized tenant/resource | issuance denied |
| ST-ISO-08 | Leakage prevention | Signed URL not logged/exposed in audit or client logs; response handled as sensitive | no secret/URL leakage in audit logs |
| ST-ISO-09 | Metadata validation | Disallowed type/oversize/missing tenant metadata | rejected |
| ST-ISO-10 | Listing | List bucket/prefix outside tenant | denied/empty |

## 6. CI and development environment

### Local development
- Node.js LTS + package manager pinned after scaffold approval.
- Supabase local stack (or isolated Supabase test project) for dev/test; no production project.
- `.env.example` with placeholder names only; real secrets in local uncommitted env/secret manager.
- `pnpm`/`npm` scripts (finalized at scaffold): dev, lint, typecheck, test:unit, test:integration, test:e2e, db:migrate, db:reset:test.

### Isolated test database strategy
- Separate test DB/project per CI run or resettable schema.
- Apply migrations from clean state before integration tests.
- Seed synthetic tenants/users/memberships only.
- Never point tests at production.
- Service-role keys used only in CI/local test setup where required; stored as secrets.

### Migration validation
- Migration files versioned in `supabase/migrations/` as the **single canonical executable source** for schema, RLS policies, grants, and privileged functions.
- `supabase/policies/` may contain documentation/review artifacts only (non-executable). It must not be applied by tooling as a separate policy source.
- CI applies migrations to empty DB.
- Check for drift (generated types/schema diff) and for dashboard/manual policy drift when adopted.
- No mutable applied migration edits.
- RLS validation covers: tables, views, functions/RPC, joins/related-table access, grants/privileged execution paths, and missing tenant context.

### CI stages (GitHub Actions)

| Stage | Trigger | Required checks |
|---|---|---|
| Static | PR/push | install, lint, typecheck |
| Unit | PR/push | Vitest unit tests, coverage threshold (set at scaffold) |
| Integration DB | PR/push | Postgres/Supabase test DB, migrations, RLS/constraint/audit tests |
| Integration API | PR/push | API authz/tenant isolation/negative tests |
| E2E | PR/push to protected branch (`master`) | Playwright smoke + MFA/tenant isolation critical paths |
| Build | PR/push | Next.js build |
| Security | PR/push/scheduled | dependency audit/secret scan (tooling chosen at scaffold) |

### Required branch protections (engineering recommendation — not PO-approved policy)
- Default branch is `master` (current repo). A branch migration is not proposed here.
- Recommendation: PR required; CI green required; no direct push to protected `master` except an explicitly approved emergency admin flow.
- Recommended required checks: lint, typecheck, unit, integration, build.
- RLS/isolation tests are required checks as soon as their corresponding database objects exist (not deferred to the final Foundation stage). E2E smoke becomes required when the E2E harness exists.

### Secret/environment handling
- GitHub Actions secrets for CI-only test credentials.
- No secrets in repo, logs, or client bundles.
- Separate env names for local/test/preview/prod.
- Production secrets never used in CI tests.

## 7. Engineering risks and unresolved decisions

### Risks
- **MFA enforcement gap:** Supabase Auth capability exists but configuration/testing may miss edge flows (recovery, session refresh). Mitigation: MFA evidence tests before Phase 1 exit.
- **Service-role misuse:** accidental service-role use in app path bypasses RLS expectations. RLS does not protect service-role operations. Mitigation: controlled service-role boundary (2.4), isolated client factories, code review, runtime/negative tests.
- **Tenant context leakage:** trusting client tenant_id. Mitigation: server-derived immutable TenantContext only (2.1/2.2), negative tests.
- **Audit incompleteness:** missing event on sensitive path. Mitigation: event catalog checklist per use-case.
- **Offline architecture drift:** Phase 1 must not preclude PWA/IndexedDB outbox. Mitigation: keep interfaces modular.
- **Monorepo/package sprawl:** premature packages. Mitigation: single app modular monolith until needed.

### Unresolved decisions (not invented)
- App directory structure approval (**PO required**).
- Supabase project/org selection and environment mapping (ops/PO confirmation).
- MFA factor choice details and lost-factor recovery operational policy (PO/ops).
- Session lifetime/refresh numeric values (OPEN).
- Sole Owner Recovery engineering workflow details before enabling (P4 resolved, workflow details open).
- Notification delivery channels/SLA (deferred; feature disabled).
- Emergency access/support access/audit export enablement workflows (disabled).
- D26-A3/A4 only if enabling those features.
- Production hosting/region/RPO/RTO (not Pilot blocker).

## 8. Phase 1 acceptance criteria and evidence requirements

Phase 1 Foundation is accepted only when:
- P1-P6 remain respected; no reopened decisions.
- Directory structure approved and scaffold implemented per approval.
- Auth/MFA mandatory for Tenant Owner/Admin with passing evidence.
- Tenant/membership/role/RLS isolation tests pass on real Postgres/Supabase test env.
- P2/P3/P4/D-03 default-deny enforced.
- Audit baseline append-only and D-26-aligned for implemented scope; no secrets logged; IP/UA not collected.
- Private storage isolation tests pass.
- CI green with required checks.
- Evidence package: commit SHA, environment, commands, timestamps, results, logs/artifacts, known limitations.

## 9. What is ready to implement immediately after approval

After PO approves directory structure and confirms environment/project setup:
1. Create scaffold and CI baseline (Step 1).
2. Configure Supabase Auth + MFA and implement auth guards (Step 2).
3. Implement tenant/membership schema + RLS + use-cases (Steps 3-5).
4. Implement role matrix and audit baseline (Steps 4,6).
5. Implement private storage boundaries (Step 7).
6. Run isolation/MFA/audit evidence suite (Step 8).

No feature-module CRUD beyond Foundation proof should start before Step 8 gate passes.
