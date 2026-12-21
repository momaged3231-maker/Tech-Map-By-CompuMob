# Phase 1 Foundation Engineering Readiness Proposal

**Date:** 2026-12-21  
**Repository:** `momaged3231-maker/Tech-Map-By-CompuMob`  
**Branch:** `master` (starting point: `74dc696`)  
**Status:** Engineering proposal / readiness package only ? **NOT implementation**. No scaffold, no packages, no migrations, no deploy, no production access.

## 1. Objective and constraints

This document prepares the engineering blueprint required to begin Phase 1 Foundation implementation after Product Owner approval.

### Fixed constraints (do not reopen)
- **P1 (provisionally approved Pilot stack):** Next.js + TypeScript; server-side modular monolith; Supabase PostgreSQL/Auth/Storage; PostgreSQL RLS + server-side authorization; PWA + IndexedDB durable outbox (planned offline architecture); Vercel/Supabase for Pilot (not final Production hosting approval); Vitest, Playwright, PostgreSQL integration tests, GitHub Actions.
- **P2:** Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, Auditor only; cannot assign/revoke Tenant Admin or Tenant Owner; cannot self-promote; Tenant Owner controls Tenant Admin assignments.
- **P3:** IT Manager cannot invite/revoke memberships or assign/change roles.
- **P4:** Sole Owner Recovery approved as controlled Platform Operator process; no automatic ownership change merely because support was contacted; engineering workflow details must be defined before enabling the feature. Feature may remain disabled.
- **P5:** Unauthenticated identifier = BOTH raw identifier and salted hash with approved safeguards (encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention/deletion policy before Production).
- **P6:** D-26 spec accepted with required corrections (applied in `93af939`) as constrained Foundation/Phase 1 security baseline. Not blanket approval of every optional feature or unresolved Production value.
- **Default deny:** unspecified permissions remain denied (D-03).
- **Disabled unless approved workflows exist:** emergency access, support access, audit export, IP/UA collection.
- **No implementation in this task:** no app scaffold/directories, no package install, no schema/migration creation, no production access, no deployment.
- **Baseline docs:** original 16 `Documentation/00-README.md`?`15-GLOSSARY.md` unchanged.

## 2. Proposed monorepo directory structure (PROPOSAL ? requires PO approval)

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
      admin/                             # Platform-operator scoped screens (disabled features gated)
    api/                                 # Route handlers ONLY as thin transport adapters
      auth/                              # Auth callbacks/session endpoints as needed
      internal/                          # Internal API adapters (no public API promise per D-22)
      health/
  src/
    core/                                # Cross-cutting foundations (no business-module imports upward)
      config/                            # Typed env loading/validation (server-only)
      auth/                              # Session principal resolution, MFA enforcement, auth helpers
      tenancy/                           # Tenant context resolution, membership checks, active-tenant rules
      authorization/                     # Permission matrix, role checks, default-deny policy engine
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
    migrations/                          # SQL migrations (immutable after apply; reviewed)
    policies/                            # RLS policy SQL sources/review artifacts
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
| `src/core/tenancy` | Resolve active tenant/membership from trusted context; enforce one-tenant Pilot policy while keeping `tenant_memberships` model | auth, db, authorization, audit | Trusting client-supplied tenant ID |
| `src/core/authorization` | Default-deny permission checks; role matrix (P2/P3/D-03) | tenancy, types | Direct UI concerns; DB writes |
| `src/core/audit` | Append-only audit event creation/redaction/catalog; no secrets | db, types, logging | Update/delete audit events; logging secrets |
| `src/core/db` | Client factories: anon/user-context/service-role (server-only, tightly scoped) | config | Service-role exposure to client/browser |
| `src/core/storage` | Private bucket/object access, signed URL issuance, path/tenant validation | db, authz, config | Public bucket defaults; client-side privileged keys |
| `src/modules/*/domain` | Pure business rules/entities | core/types/validation | DB/network/framework imports |
| `src/modules/*/application` | Use-cases orchestrating authz, tenancy, validation, audit, persistence | core/*, module domain/infrastructure/contracts | Next.js request objects; UI |
| `src/modules/*/infrastructure` | SQL/Supabase queries, mappings | core/db, domain/contracts | Authorization decisions (must be in app/core authz) |
| `src/modules/*/contracts` | DTOs/schemas for boundaries | core/types/validation | Infrastructure details |
| `supabase/migrations` | Versioned schema changes | SQL only | Manual prod edits; mutable applied migrations |
| `supabase/policies` | RLS policy definitions/review | SQL only | Permissive cross-tenant policies |
| `tests/*` | Automated evidence | app/src/test helpers | Production credentials/data |

### 2.2 Dependency rules (enforced in CI when scaffolded)
- `app -> interfaces/application/core` only; no `app -> infrastructure` directly.
- `core -> core` (acyclic, limited); `core` must not import `modules`.
- `modules -> core + own domain/contracts`; cross-module calls only via explicit application contracts/services.
- `domain` is pure (no DB/HTTP/storage SDK).
- `infrastructure` has no authorization logic.
- Service-role/admin DB client allowed only in server-only modules with explicit justification; never imported by client components.

### 2.3 Meaningful alternatives / trade-offs

| Area | Proposed | Alternative | Trade-off | Recommendation |
|---|---|---|---|---|
| App location | `app/` at repo root (Next.js convention) with `src/` for domain code | `src/app/` | Root `app/` is simplest for Next.js; `src/app/` also fine. Either acceptable. | **Recommend `app/` at root + `src/` for core/modules** for clear separation. |
| API shape | Route handlers as thin adapters + server actions/use-cases internally | Route handlers only | Server actions reduce boilerplate but need careful CSRF/auth boundaries; route handlers are explicit for API-like calls. | Use server actions for UI mutations only when authz/audit/idempotency wrappers are standardized; keep route handlers for explicit internal endpoints. |
| Supabase client boundaries | Three explicit clients: browser anon, server user-context, server service-role (isolated) | Single client pattern | Single client risks privilege leakage. | Three-boundary model required. |
| RLS management | SQL migrations + SQL policy files reviewed in PR | Dashboard-only policy edits | Dashboard edits drift and are unauditable. | Migration-controlled SQL only. |
| Test DB | Supabase local/Postgres test container with migrations applied | Shared remote dev DB | Shared DB causes flaky tests and data risk. | Isolated local/CI DB only. |
| Offline outbox | IndexedDB outbox + server idempotency ledger (P1) | LocalStorage queue | LocalStorage is fragile/unsafe for structured data. | IndexedDB only for outbox metadata. |

## 3. Phase 1 vertical-slice implementation plan

Phase 1 scope is **Foundation**: identity/tenancy/membership/RBAC/RLS/audit baseline + private storage boundary + CI evidence. No feature-module business CRUD beyond what is needed to prove the foundation.

### Step 1 ? Development/test environment and CI baseline
- **Dependencies:** PO approval of directory structure; P1 provisional stack acknowledged.
- **Work:** scaffold app (after approval), env validation, Supabase local/test project config, migration pipeline, lint/typecheck/test scripts, GitHub Actions.
- **Acceptance criteria:** clean install/build on CI; env schema validates required vars; no production secrets; migrations apply on empty test DB.
- **Test evidence:** CI run log, `lint/typecheck/build` pass, migration apply log.
- **Exit gate:** reproducible local + CI green baseline.

### Step 2 ? Managed authentication and mandatory MFA
- **Dependencies:** Step 1; Supabase Auth project/config; MFA configuration.
- **Work:** auth callback/session handling, server-side principal resolution, mandatory MFA enrollment/challenge enforcement for Tenant Owner/Admin, logout/session revocation.
- **Acceptance criteria:** Tenant Owner/Admin cannot access protected tenant app without MFA satisfied; unauthenticated requests denied; no secrets in logs/local storage.
- **Test evidence:** integration/E2E MFA enforcement tests; negative bypass tests; audit events for auth outcomes (per P6 baseline).
- **Exit gate:** MFA evidence for Owner/Admin + session/auth tests green.

### Step 3 ? Tenant and membership foundation
- **Dependencies:** Step 2.
- **Work:** `tenants`, `users` profile link, `tenant_memberships` schema; Pilot one-tenant-per-user policy enforcement; Platform Operator tenant provisioning flow (internal/admin only); active/suspended/deactivated membership states.
- **Acceptance criteria:** membership required for tenant access; suspended/deactivated/inactive membership denied; Pilot one-user-one-tenant policy enforced; future-extensible `UNIQUE(tenant_id,user_id)` (no permanent global unique user constraint).
- **Test evidence:** DB constraint tests; API membership tests; provisioning audit events.
- **Exit gate:** tenant/membership invariants and tests pass.

### Step 4 ? Role assignment and server-side authorization
- **Dependencies:** Step 3.
- **Work:** role model (Owner/Admin/IT Manager/Engineer/Technician/Viewer/Auditor/Platform Operator boundary), permission matrix implementation, default-deny checks in use-cases/API adapters.
- **Acceptance criteria:** P2/P3/D-03 rules enforced server-side; Tenant Admin cannot assign Admin/Owner or self-promote; IT Manager cannot manage memberships/roles; unspecified permissions denied.
- **Test evidence:** role-matrix integration tests; negative privilege-escalation tests.
- **Exit gate:** authorization matrix tests green.

### Step 5 ? PostgreSQL RLS and tenant isolation
- **Dependencies:** Steps 3-4.
- **Work:** RLS enabled on tenant-scoped tables; policies for select/insert/update/delete by tenant membership/role; service-role boundaries documented; no direct privileged key in client.
- **Acceptance criteria:** cross-tenant reads/writes blocked by RLS and by API; missing/invalid tenant context denied.
- **Test evidence:** DB-level RLS tests; API cross-tenant tests; storage policy tests (Step 7).
- **Exit gate:** tenant-isolation suite green.

### Step 6 ? Append-only audit baseline (D-26 aligned)
- **Dependencies:** Steps 2-5.
- **Work:** audit event schema/table, append-only controls, controlled insert path, event catalog for implemented Phase 1 actions (auth, membership/role changes, tenant lifecycle/support-access attempts if any endpoint exists), redaction, P5 identifier handling, IP/UA NOT COLLECTED.
- **Acceptance criteria:** required events emitted; no secrets/OTP/token/cookie/auth header logged; tenant-role UPDATE/DELETE on audit table denied; audit rows immutable via app API.
- **Test evidence:** DB privilege tests, audit event integration tests, redaction tests.
- **Exit gate:** audit baseline tests green; D-26 open/conditional items remain disabled/unimplemented as required.

### Step 7 ? Private storage and tenant-scoped file access
- **Dependencies:** Steps 3-5.
- **Work:** private buckets, tenant-scoped object path convention, server-mediated signed URL issuance, metadata validation.
- **Acceptance criteria:** no public bucket; cross-tenant object access denied; signed URLs short-lived and authorized.
- **Test evidence:** storage integration tests (read/write/list/URL issuance).
- **Exit gate:** storage isolation tests green.

### Step 8 ? Initial automated verification and security evidence
- **Dependencies:** Steps 1-7.
- **Work:** consolidate CI jobs, evidence artifacts, negative-test suite, release gate checklist for Foundation.
- **Acceptance criteria:** all required checks pass in CI; evidence package captured (commit SHA, env, commands, results, logs).
- **Test evidence:** CI run, test reports, migration/RLS proof.
- **Exit gate:** Foundation gate ready for PO/engineering review.

## 4. Mandatory MFA verification plan

### Policy (approved)
Tenant Owner and Tenant Admin must not be able to operate without mandatory MFA. Provider capability alone is not evidence of compliance.

### Required provider configuration (implementation-time checklist)
- Supabase Auth project MFA enabled for supported factor(s) chosen during implementation (TOTP/WebAuthn as supported; exact factor choice is implementation detail, must satisfy mandatory MFA).
- Tenant Owner/Admin roles flagged in app-level policy and enforced server-side.
- No bypass role, no "remember device" bypass unless explicitly approved later (none approved now).
- Session creation/refresh gated on MFA-completed state for Owner/Admin.
- Recovery/reset flows must not result in MFA-less privileged session.

### Enrollment and challenge flows
- **Enrollment:** on first privileged access (or admin-forced setup), Owner/Admin is directed to MFA enrollment before protected app access.
- **Challenge:** each login/session requiring auth for Owner/Admin requires MFA challenge completion.
- **Protected sessions:** server-side middleware/use-case guard checks authenticated + MFA-satisfied + active membership + authorized role.

### Enforcement points
- Login callback/session issuance.
- Server-side route protection (`app/(app)` layout/server guard).
- API/route handler/service-layer authorization.
- Sensitive admin actions (role/membership/tenant settings) re-verify active privileged session.

### Recovery and session revocation considerations (no unapproved numeric policies)
- Password recovery does not bypass MFA for Owner/Admin.
- Session revocation on role downgrade/removal/suspension/deactivation.
- Lost-factor recovery workflow: **OPEN/needs PO-approved operational policy before enablement**; until then do not implement self-service MFA bypass.
- Session lifetime/refresh numeric values: **OPEN** (do not invent).

### Tests proving enforcement
| ID | Test | Expected |
|---|---|---|
| MFA-01 | Owner login with password only | Access to protected app denied; MFA challenge/enrollment required |
| MFA-02 | Admin login with password only | Denied until MFA satisfied |
| MFA-03 | Owner completes MFA | Access granted |
| MFA-04 | Admin completes MFA | Access granted |
| MFA-05 | Session token without MFA claim used on protected route/API | 401/403 denied |
| MFA-06 | Role downgraded from Admin to non-privileged | privileged session invalidated/rechecked per policy |
| MFA-07 | Recovery flow attempts privileged access | MFA still required |
| MFA-08 | Non-Owner/Admin user (if MFA not mandated by PO) | follows approved policy only; no accidental bypass for Owner/Admin |

### Negative bypass tests
- Direct API call with valid password-auth session but no MFA.
- Replay old pre-MFA session after MFA policy enforced.
- Tampered client flag/claim.
- Attempt to access admin route by role only without MFA state.
- Disable MFA factor then access protected action (must be blocked/re-enrolled).

## 5. Tenant isolation verification strategy

All tests use isolated dev/test DB and synthetic data. Never Production data.

### 5.1 Database / RLS matrix

| ID | Scope | Test | Expected |
|---|---|---|---|
| DB-RLS-01 | Every tenant-scoped table | Enumerate tables with tenant_id/tenant ownership path; assert RLS enabled | No tenant-scoped table without RLS/policy |
| DB-RLS-02 | SELECT | User A (tenant A) selects tenant B rows by direct query | 0 rows / denied |
| DB-RLS-03 | INSERT | User A inserts row with tenant_id=B | denied / constraint fail |
| DB-RLS-04 | UPDATE | User A updates tenant B row | 0 rows affected / denied |
| DB-RLS-05 | DELETE | User A deletes tenant B row | 0 rows affected / denied |
| DB-RLS-06 | Missing context | Query with no authenticated tenant context | denied/no rows |
| DB-RLS-07 | Invalid membership | Auth user with no active membership | denied/no rows |
| DB-RLS-08 | Suspended/deactivated | Membership inactive/suspended/deactivated | denied |
| DB-RLS-09 | Service-role boundary | Service-role used only by server-side privileged jobs; never exposed to client | static/code review + runtime test |
| DB-RLS-10 | Privileged paths | Admin/service operations scoped and audited | only allowed path succeeds |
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

| ID | Scope | Test | Expected |
|---|---|---|---|
| ST-ISO-01 | Private bucket | Anonymous/public read | denied |
| ST-ISO-02 | Cross-tenant read | Tenant A requests tenant B object | denied |
| ST-ISO-03 | Cross-tenant write | Tenant A uploads to tenant B path | denied |
| ST-ISO-04 | Signed URL auth | Signed URL for unauthorized user | denied/invalid |
| ST-ISO-05 | Signed URL expiry | Expired URL | denied |
| ST-ISO-06 | Path ownership | Object key tenant prefix mismatch | denied |
| ST-ISO-07 | Metadata validation | Disallowed type/oversize/missing tenant metadata | rejected |
| ST-ISO-08 | Listing | List bucket/prefix outside tenant | denied/empty |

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
- Migration files versioned in `supabase/migrations/`.
- CI applies migrations to empty DB.
- Check for drift (generated types/schema diff) when adopted.
- No mutable applied migration edits.

### CI stages (GitHub Actions)

| Stage | Trigger | Required checks |
|---|---|---|
| Static | PR/push | install, lint, typecheck |
| Unit | PR/push | Vitest unit tests, coverage threshold (set at scaffold) |
| Integration DB | PR/push | Postgres/Supabase test DB, migrations, RLS/constraint/audit tests |
| Integration API | PR/push | API authz/tenant isolation/negative tests |
| E2E | PR/push to main/protected | Playwright smoke + MFA/tenant isolation critical paths |
| Build | PR/push | Next.js build |
| Security | PR/push/scheduled | dependency audit/secret scan (tooling chosen at scaffold) |

### Required branch protections (proposal)
- PR required; CI green required; no direct push to protected main/master except approved admin flow.
- Required checks: lint, typecheck, unit, integration, build, e2e smoke (as available).

### Secret/environment handling
- GitHub Actions secrets for CI-only test credentials.
- No secrets in repo, logs, or client bundles.
- Separate env names for local/test/preview/prod.
- Production secrets never used in CI tests.

## 7. Engineering risks and unresolved decisions

### Risks
- **MFA enforcement gap:** Supabase Auth capability exists but configuration/testing may miss edge flows (recovery, session refresh). Mitigation: MFA evidence tests before Phase 1 exit.
- **RLS bypass via service role:** accidental service-role use in app path. Mitigation: isolated client factories, code review, tests.
- **Tenant context leakage:** trusting client tenant_id. Mitigation: server-derived context only, negative tests.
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
