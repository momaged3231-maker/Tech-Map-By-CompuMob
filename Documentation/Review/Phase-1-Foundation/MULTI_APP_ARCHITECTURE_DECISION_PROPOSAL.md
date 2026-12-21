# TechMap — Independent Backend Architecture Decision Proposal

**Status:** APPROVED by Product Owner 2026-12-22 (including three implementation conditions/gates in §12.4 as updated). This approved proposal is the supporting record for ADR-P0-009 / ARCH-2026-12-22. Implementation gates remain mandatory: (1) Supabase Auth + BFF session lifecycle proof; (2) PostgreSQL role/RLS isolation + bypass-resistance proof; (3) Worker deferred until a real approved use case exists.
**Repository:** `momaged3231-maker/Tech-Map-By-CompuMob` · **Branch:** `master` · **Base HEAD:** `40435f5bbbd5052c3e869076ffe6004aac00dd03`
**Date:** 2026-12-21
**Role:** Senior Software Architect / Staff Backend Engineer

> **Scope notice:** Architecture design only. No scaffold, packages, code, migrations, CI, deployment, or production changes were made to produce this proposal. Original 16 baseline documents unchanged.

---

## 1. Executive architecture recommendation

**Recommendation:** Adopt a **multi-app monorepo** with a **genuinely independent NestJS (Node.js + TypeScript) REST API** as a **modular monolith**, Strict Clean Architecture inside the API, a Next.js web/PWA frontend that consumes the API over HTTPS only, an independently deployable worker, and a future Windows Collector placeholder. Build the API first as the single owner of business authorization, tenant isolation enforcement, audit emission, and storage authorization.

| Decision | Recommendation |
|---|---|
| Repository shape | Multi-app monorepo (`apps/*` + `packages/*` + `infrastructure/*`), single project repo (continues resolved Monorepo direction — see §12 for P1 deviation) |
| Frontend | `apps/web` — Next.js + TypeScript (App Router); PWA shell in scope, **offline sync deferred (not Phase 1)**. Browser code holds only publishable/anon keys; never service-role, never direct PostgreSQL |
| Backend framework | **`apps/api` — NestJS + TypeScript**, REST + OpenAPI, modular monolith |
| Workers | `apps/worker` — separate Node.js + TypeScript process (future/deferred runtime boundary, §9) that interacts with business capabilities **only via private machine-authenticated Internal API**; it must not import `apps/api` implementations or duplicate business rules |
| Collector | `apps/collector` — future Windows Service placeholder only; outbound HTTPS to ingestion API; never direct DB |
| Database | Shared Supabase PostgreSQL initially; RLS + server-side authorization (approved) |
| Auth | Supabase Auth (managed), subject to implementation-time confirmation; API verifies JWT + `aal2` server-side for Tenant Owner/Admin |
| Storage | Supabase Storage private buckets; API authorizes signed-URL issuance |
| Contracts | REST/JSON + generated OpenAPI; internal API only (no public API promise — D-22) |

**Why this shape fits TechMap:** business authorization and tenant isolation must be enforceable independently of any one client (web today; other clients / Collector ingestion / worker jobs tomorrow). Hosting the rules only inside Next.js server components/actions would permanently couple every future client to the web app. An independent API makes the trust boundary explicit: *untrusted clients → authenticated API → RLS-protected PostgreSQL*, with the API as the only place business authorization is decided.

**Consequences:** one extra deployable in Pilot (API + web + Supabase services), a network hop web→API, and explicit contract versioning work. Accepted deliberately for client independence and enforceable clean boundaries (§11).

---

## 2. Target directory structure (proposal)

```text
apps/
  web/                 # Next.js + TypeScript frontend/PWA (no DB, no service-role)
    src/
      app/             # Routes/layouts/screens only
      features/        # Client feature components/hooks (presentation only)
      lib/api-client/  # Generated API client usage, session token attachment
      offline/         # PWA service worker registration, IndexedDB outbox (Phase 6)
  api/                 # Independent NestJS REST API (modular monolith) — owns business authz
    src/
      main.ts bootstrap.ts
      common/          # Cross-cutting presentation: filters, interceptors, guards composition
      modules/         # Business modules, each Clean-Architected internally (§6)
        identity-tenancy/
        customers-projects-sites/
        assets-network/
        drawings/
        operations/
        audit/
        sync/
        discovery-ingestion/   # Future; Collector ingestion boundary only
  worker/              # Future/deferred background-job runtime boundary (see §4.1, §9); no Phase 1 runtime required
    src/
      jobs/            # Job handlers (thin; call Internal API only — never import apps/api)
      main.ts
  collector/           # FUTURE Windows Service placeholder — documentation/README only now

packages/
  domain/              # Genuinely shared pure primitives/value objects ONLY (no framework, no I/O); business entities stay in owning modules
  contracts/           # OpenAPI-generated client/types + shared error/response primitives
  application/         # Shared contract interfaces/types ONLY (no use-case implementations; implementations live in apps/api modules)
  security/            # Pure security primitives: TenantContext, Permission, assurance types (no secrets)
  observability/       # Logger, correlation-ID, redaction helpers (no business logic)
  config/              # Typed env schemas per app (schema only; values from runtime secrets)
  testing/             # Test DB/fixtures/helpers (synthetic data only)

infrastructure/
  supabase/
    migrations/        # CANONICAL executable SQL: schema + RLS + grants (versioned, reviewed)
    seed/              # Dev/test synthetic seed only
    tests/             # SQL/RLS assertions where adopted

tests/
  integration/         # Real PostgreSQL/Supabase: RLS, constraints, audit immutability
  contract/            # OpenAPI consumer/provider contract tests
  security/            # Tenant-isolation / authz / MFA negative suites (DB + API + Storage)
  e2e/                 # Playwright web journeys + API smoke journeys

scripts/               # Dev/CI utilities only (no business logic)
.github/workflows/     # CI pipelines (no production deploy in this proposal)
Documentation/         # Existing baseline (unchanged) + Review/ proposals/decisions
```

### Structural adjustments vs the requested sketch (with reasons)

| Adjustment | Reason |
|---|---|
| `packages/application` narrowed to shared contract interfaces/types only — **no use-case implementations** | Prevents a god-package duplicating/misplacing `apps/api` application services; Worker never imports API implementations via this package |
| `packages/contracts` = generated client + primitives, not hand-written DTOs duplicated in web and api; `packages/domain` = shared pure primitives only (business entities stay in owning modules) | Single OpenAPI source of truth; prevents drift (§7) and a generic shared-domain dump |
| `packages/security` holds pure types/helpers only (TenantContext/Permission/assurance types); enforcement lives in `apps/api` | Security decisions must not be client-side; web/worker receive types only, never policy authority |
| `apps/api/src/common` limited to presentation plumbing | Prevents cross-cutting business logic hiding outside modules |
| `apps/collector` = placeholder README, no code | Future Windows Service; designing now would be premature |
| `infrastructure/supabase/policies/` omitted as executable source | Migrations are the single canonical RLS source (prior correction preserved) |

**Alternatives considered:** keeping `src/` single-app layout (rejected: cannot achieve independent API deployability); microservices per domain (rejected: premature operational cost, §9). **PO approval required:** yes — directory structure + this deviation (§12).

---

## 3. Backend framework: NestJS vs Fastify

### 3.1 Comparison against TechMap requirements

| Criterion | NestJS (Node.js + TypeScript) | Fastify (Node.js + TypeScript) | TechMap implication |
|---|---|---|---|
| Strict Clean Architecture enforcement | Built-in modules, DI container, providers; layering enforceable by convention + lint/import boundaries | No DI/module system by default; must hand-build encapsulation (e.g., `fastify-plugin`, custom bootstrapping) | NestJS makes the §5 rules cheaper to enforce consistently |
| Modular Monolith inside API | First-class modules per business module; shared kernel via explicit providers | Modular via plugins, but boundaries are DIY | NestJS modules map 1:1 to §6 module template |
| Multi-tenancy / tenant isolation | Guards/interceptors/filters compose a request-context pipeline (authn → TenantContext → authz → audit) | Hooks/preHandlers can do it, but composition is bespoke per route | Security pipeline uniformity favours NestJS |
| RBAC / server-side authorization | Guards + decorators + policy services; default-deny at controller/use-case boundary | Manual decorator-free checks; easy to forget a hook | NestJS reduces missed-check risk |
| PostgreSQL RLS integration | Provider-managed clients (user-context vs privileged) injected per use-case | Manual singletons; boundary discipline DIY | Both possible; NestJS DI makes user-context vs service-role separation auditable |
| Managed auth + mandatory MFA | Guard verifies JWT/`aal2`; strategy/adapter pattern isolates Supabase specifics | Manual JWT verification plumbing | NestJS passport/custom guard pattern is well-trodden |
| Audit logging / security controls | Interceptors add correlation/redaction/technical metadata; **business audit events are invoked explicitly via Audit Port from use-cases in the same transaction** (§8.1) | Decorate/hooks DIY | Explicit use-case audit port + DB atomicity fits D-26 baseline; interceptor alone is insufficient |
| OpenAPI generation | `@nestjs/swagger` generates OpenAPI from controllers/DTOs | `@fastify/swagger` + schema-first JSON Schema | NestJS: decorator-driven, less JSON-Schema duplication; Fastify: schema-first is elegant but verbose for many DTOs |
| Testing (unit/integration/contract/E2E) | `@nestjs/testing`, supertest integration, contract tests from generated spec | Lightweight unitability; supertest/light-my-request excellent | Both strong; NestJS test harness standardizes onboarding |
| Background jobs / future integrations | BullMQ/queue adapters as infrastructure providers; scheduled tasks supported | BullMQ etc. equally possible | Tie — neither decides |
| Performance / footprint | Heavier runtime, reflection overhead; ample for TechMap scale | Faster, leaner | No measured TechMap need for raw throughput now; correctness > microperf |
| Long-term maintainability / onboarding | Opinionated structure; new hires follow the template; conventions reduce debate | Freedom to design; risk of divergent per-module patterns | Multi-contributor project favours opinionated NestJS |

### 3.2 Recommendation

**Decision: NestJS.**
**Reason:** TechMap's binding constraints are *enforceable boundaries* (Clean Architecture, default-deny authz, centralized audit/MFA/tenant pipeline, generated contracts), not raw HTTP throughput. NestJS provides the module/DI/guard/interceptor machinery to enforce those boundaries uniformly across modules with less bespoke scaffolding, directly improving security reviewability and onboarding.

**Consequences:** heavier framework, decorator/reflect metadata conventions to learn, and NestJS-specific testing patterns. Mitigated by restricting NestJS to presentation/infrastructure concerns — domain and application layers remain framework-free (§5), so modules stay portable.

**Alternatives considered:** Fastify (rejected for this project phase: equally capable HTTP core, but every architectural guarantee would be hand-built and hand-reviewed per module; acceptable only if the team already operates a proven internal Fastify Clean-Architecture template — none exists in this repo). Express (rejected: weakest structure/contract story).

**PO approval required:** yes — framework selection is part of the §12 deviation approval. (Engineering recommendation, not yet approved.)

---

## 4. Application boundaries and dependency matrix

| App | Owns | May depend on | Must never |
|---|---|---|---|
| `apps/web` | UI/PWA, session token handling (browser Supabase client, publishable key only), IndexedDB outbox (Phase 6), calling API | `packages/contracts` (generated client), `packages/security` types, `packages/config` (public config only) | Access PostgreSQL directly; hold service-role key; decide business authorization; issue signed URLs |
| `apps/api` | **All business authorization + use-cases**, tenant-context resolution, MFA assurance checks, audit emission, storage-URL issuance authorization, idempotency/sync processing | `packages/domain`, `packages/application` (shared ports), `packages/security`, `packages/observability`, `packages/config`, Supabase (Postgres/Storage/Auth verification) | Expose service-role key to clients; trust client tenant IDs; contain UI |
| `apps/worker` (future/deferred) | Background computation/external I/O only; submits results/completions to API Internal API (§4.1). Owns no business rules, no authoritative state changes | Internal-API client (`packages/contracts`), pure types/utilities | Import `apps/api` implementations; duplicate business rules; independently authorize tenant users; invent/trust tenant/user/actor IDs; hold broad DB/service-role credentials; run without tenant context/idempotency |
| `apps/collector` (future) | Outbound discovery collection on Windows; HTTPS ingestion to API | `packages/contracts` (ingestion client only), OS/network APIs | Connect to PostgreSQL directly; hold DB credentials/service-role; change network-device configuration |

**Key rules:**
- Web → API is the only browser path to data. No direct DB access from web, by construction (no DB driver/credentials in `apps/web`).
- API is independently deployable/usable: it must run and serve contract tests with the web app absent.
- Worker interacts **only** through the private machine-authenticated Internal API (§4.1/§9) — it does not import `apps/api` code and does not execute API use-cases directly.
- Collector (future) interacts only via authenticated HTTPS ingestion endpoints on the API.

### 4.1 API / Worker trust boundary and job protocol (corrected)

**Contradiction resolved:** business modules/use-cases live under `apps/api/src/modules/*`. The Worker is a separate deployable app and **must not import implementation files from `apps/api`** (directly or via `packages/application`). Shared packages contain genuinely shared pure contracts/types/utilities only. `apps/api` remains the **sole owner** of business use-cases, authorization, `TenantContext` resolution, audit emission, job claiming/leasing, and authoritative persistence.

**Interaction protocol (Phase 1/Pilot model):**
1. **API transaction:** business mutation + required audit event + durable outbox job row are persisted **atomically in one PostgreSQL transaction** by the API (user-context DB access, §8.2).
2. **Claim:** Worker requests available work via **private machine-authenticated Internal API** (§4.2). API **claims/leases** the job atomically in DB and returns a limited, validated job envelope (job ID, job type, tenant scope *as persisted by API*, payload refs, idempotency key, lease expiry).
3. **Execute:** Worker performs only permitted background computation or external I/O described by the job type. It applies no authoritative business changes itself.
4. **Complete:** Worker submits completion/result via the authenticated Internal API (claim token/lease ID + idempotency key + result payload).
5. **Apply:** API validates claim ownership/lease, job exists, tenant scope matches persisted job record, idempotency (duplicate completion = no-op success), permitted effects for that job type, and audit requirements — then applies authoritative state in a transaction with audit event(s).
6. **Failure/expiry:** failed/expired claims release or dead-letter per approved job policy (values open); no partial authoritative effects.

**Actor recording (both, always):** every job/audit trail distinguishes **initiating actor** (human user or system principal that caused the work, from API persisted record) vs **executing actor** (Worker service identity). The Worker never invents or alters initiating actor, tenant ID, or user context; the API derives job context solely from its trusted persisted job record.

### 4.2 Worker machine authentication (proposed mechanism)

**Proposed Pilot mechanism: short-lived signed service JWT (asymmetric) + private-network restriction.** Supabase Service Role is **never** used as Worker identity.

| Control | Specification |
|---|---|
| Identity token | Worker obtains/presents a short-lived JWT signed with Worker's **asymmetric private key** (RS256/EdDSA; private key only in Worker runtime secret store, never in repo/logs). API verifies signature against Worker's published public key(s)/JWKS, plus `iss` = exact Worker service identity, `aud` = TechMap Internal API, `exp`/`nbf` validity (short-lived, minutes-scale; exact TTL is an implementation-gate value, not a PO policy invented here), and required scope claim limited to job claim/complete operations |
| Impersonation protection | API accepts only the registered Worker `iss`/key IDs; unknown issuers/keys, unsigned/`none` tokens, and user JWTs (incl. Supabase user/Service Role tokens) are rejected on Internal API routes. Key rotation via dual-public-key window; compromised key revocation = remove public key + rotate Worker key |
| Replay protection | Each token carries unique `jti`; API caches seen `jti` until `exp` and rejects reuse. Claim/complete calls additionally require lease/claim token bound to job ID + idempotency key; duplicate completion with same idempotency key is a no-op, replay with different payload is rejected. Short token lifetime + `jti` cache + lease binding together prevent capture-replay |
| Network restriction | Internal API bound to private ingress / allowlisted Worker egress only; not publicly routable beyond that restriction. TLS (HTTPS) always; mTLS may replace/augment JWT if hosting provides it (alternative, not Pilot default) |
| Least privilege | Token scopes limited to claim/complete for specific job types; no tenant-data read scope, no admin scope |
| Alternatives considered | (a) Shared-secret HMAC — rejected as default (shared-secret theft = impersonation, harder rotation); (b) mTLS client certificates — acceptable alternative if platform supplies it; (c) Supabase Service Role as Worker identity — **rejected/forbidden** (bypasses RLS, conflates DB privilege with service identity, no job-level scoping) |

**Identity separation (no mixing):** Worker JWT `sub`/`iss` proves **executing actor = Worker service identity only**. **Initiating actor** is never taken from Worker token or Worker payload; API copies it from the trusted persisted job record created in step 1. Audit/job records store both fields distinctly (`initiating_actor_*`, `executing_actor = worker:<service-id>`). API rejects claim/complete if payload attempts to set/alter initiating actor, tenant ID, or user ID inconsistently with the persisted record.

**Claimed capabilities (explicit):** the Worker may remain a documented/future runtime in Phase 1 until an approved background-job use-case requires it (§13). No sync-processing stub is created to justify a Worker.

**Limitations & alternatives considered (security boundary not silently changed):**
| Limitation of Internal-API model | Alternative | Why not adopted for Pilot |
|---|---|---|
| Extra authenticated HTTP hop; API is on the critical path for job claim/complete | Shared `packages/application` use-case execution in Worker process | Rejected: couples deployables to API internals, duplicates authz/audit context handling, blurs sole-owner boundary |
| API throughput bounds job claiming | Worker direct DB claim/lease + direct mutations | Rejected: requires broad DB credentials/service-role, bypasses RLS expectation, violates sole-owner persistence |
| (Accepted) | Direct-DB worker with narrow job tables only | Rejected for Pilot: still widens credential surface; revisit only with explicit PO/security approval + scoped grants/tests |

**PO approval required:** yes (protocol + Internal API surface as part of §12 approval).

---

## 5. Strict Clean Architecture rules

**Correct dependency direction (dependencies point inward):**

```
Presentation (HTTP controllers, DTOs) ──uses──▶ Application (use-cases, ports)
Infrastructure (DB/Storage/Auth adapters) ──implements──▶ Application/Domain ports
Application ──depends on──▶ Domain (pure entities/rules)
Domain ──depends on──▶ nothing (no framework, network, DB, HTTP)
```

Inward arrow means: *outer layers depend on inner abstractions; inner layers never import outer layers.*

**Enforceable rules:**
1. `domain` imports nothing technical (no NestJS, Supabase, pg, HTTP types).
2. `application` depends on `domain` + port interfaces it declares; it does not import infrastructure implementations (composition root binds them).
3. `infrastructure/adapters` implement ports; they contain no authorization decisions.
4. `presentation/http` translates HTTP ↔ application inputs/outputs only; validation at this boundary; no business rules, no SQL.
5. Cross-cutting pipeline (authn, TenantContext, authz guard, error filter) lives in API presentation/common wiring, invoked by every route — never re-implemented per controller. Interceptors may add correlation IDs/redaction/technical metadata only; **business audit events are never generated by interceptor alone** (§8.1).
6. No module imports another module's `infrastructure/` or `domain/` internals; cross-module interaction only via published application contracts/ports (§6).
7. Boundary enforcement in CI: import-lint rules (e.g., ESLint `no-restricted-imports` / dependency-cruiser) fail the build on forbidden edges; reviewed in PRs.

**Alternatives considered:** hexagonal-lite without NestJS modules (rejected: DIY enforcement). **PO approval required:** architecture rules as part of directory approval.

---

## 6. Backend module structure and interaction

Each API business module follows the same internal template:

```
modules/<name>/
  domain/           # Entities, value objects, domain invariants (pure)
  application/      # Use-cases (commands/queries), orchestration, transaction boundaries
  ports/            # Interfaces: repositories, authz checks, audit writer, storage, clock, IDs
  infrastructure/   # Adapters: Supabase/Postgres queries, Storage calls, external clients
  presentation/
    http/           # Controllers, DTOs, OpenAPI decorators, route mapping
  tests/            # Unit (domain/application) + module integration tests
```

**Module communication rules:**
- Modules expose a narrow **public application contract** (use-case interfaces/DTOs) consumed by other modules' application layers.
- **Data ownership ≠ query composition.** Each module owns its tables, write paths, and business rules; writes never bypass the owning module. Deliberate cross-module SQL JOINs / read models / query projections **are allowed** where needed, provided: authorization + tenant isolation preserved (RLS + server authz), ownership remains clear (projection owned/documented by consuming module), write rules stay with owner, dependency graph stays **acyclic**, and performance is tested. Ad-hoc joins that create hidden coupling or cycles remain forbidden.
- Shared-kernel concepts (TenantContext, Permission, AuditEvent, ids) live in `packages/domain`/`packages/security` — owned once, imported by all.
- Circular module dependencies are a build/review failure; extract a shared kernel concept instead of coupling modules.

**Initial Phase 1 modules only:** `identity-tenancy` (tenants/memberships/roles), `audit` (append-only writer + read contract). Others (`customers-projects-sites`, `assets-network`, `drawings`, `operations`, `sync`, `discovery-ingestion`) are boundary placeholders — no premature implementation. Offline sync, Work Orders, Monitoring, and Discovery remain deferred/out of Phase 1 scope.

---

## 7. API contract and versioning strategy

**Decision: REST/JSON + generated OpenAPI, internal API (D-22).**

| Topic | Specification |
|---|---|
| Versioning | URI major version: `/api/v1/...`. Breaking changes require `/api/v2` + migration note; additive changes within v1 are non-breaking. No public SLA promised |
| Base conventions | UUIDs; `data`/`meta.requestId` success envelope and `error{code,message,details?,requestId}` error envelope (aligned to baseline `06-API_CONTRACT.md`); correlation ID server-generated and returned |
| Validation | Presentation-boundary DTO validation (NestJS pipes); application re-validates domain invariants; allowlisted filters/sort/pagination only — never client SQL/order expressions |
| Errors | Stable machine `code` + safe message; map domain outcomes to HTTP semantics (401 unauthenticated, 403 forbidden, 404 not-found-or-inaccessible — never leak cross-tenant existence, 409 conflict/version, 422 validation). No SQL/stack/secret leakage |
| Authn/authz boundary | `Authorization: Bearer <Supabase access token>`; API verifies signature/expiry/issuer/audience + `aal2` where required; TenantContext derived server-side from active membership — **client-supplied tenant IDs are never trusted** (selector only after authorization, per baseline) |
| Idempotency | `Idempotency-Key` required on retryable mutations (sync submission, creates with duplicate risk); `If-Match`/version token for optimistic concurrency on mutable resources; server-side dedup ledger (Phase 6 sync) |
| Contract testing | Generate OpenAPI from NestJS DTOs in CI; fail on breaking-diff vs committed spec; consumer tests for web client; provider contract tests for API |
| Future clients | Non-web clients (Collector ingestion, worker callbacks, future apps) authenticate as distinct principals (machine/service identities) against versioned internal endpoints; still no public customer API promise |

**Consequences:** DTO/OpenAPI maintenance is a first-class deliverable; generated TS client in `packages/contracts` is consumed by web to prevent hand-written drift. **Alternatives:** RPC/server-actions only (rejected: couples clients to Next.js); GraphQL/gRPC (rejected now: unjustified complexity). **PO approval required:** yes, as part of backend-separation approval; no public-API commitment is created.

---

## 8. Authentication, tenant isolation, RLS, storage, and audit boundaries

All approved security decisions preserved unchanged:

| Boundary | Rule |
|---|---|
| Authentication | Supabase Auth (managed; implementation-time confirmation still required). API is the verifier: validate JWT signature/audience/issuer/expiry server-side; `aal1` insufficient, **`aal2` required** for Tenant Owner/Admin protected access; fail closed if assurance unverifiable; client-controlled assurance flags forbidden. No invented session/challenge numeric policies |
| Tenant context | Resolved server-side in API from verified identity + active `tenant_memberships` row (Pilot: one tenant per user policy; `UNIQUE(tenant_id,user_id)`; no permanent global unique-user constraint — D-01). Immutable request-scoped `TenantContext`; never from client input |
| Authorization | Default-deny in API (guards + use-case checks): P2/P3/D-03 boundaries enforced server-side; unspecified permissions denied; Platform Operator outside tenant RBAC, no standing tenant access |
| Database / RLS | **Single primary Pilot path:** API → direct PostgreSQL (`pg`) with **transaction-scoped verified JWT claims** (§8.2) so RLS evaluates identity/tenant per transaction. PostgREST is not the Pilot primary path. Service-role only via controlled boundary: verified actor, explicit authz, explicit tenant/resource scope, validation, audit — **RLS does not protect service-role ops**. Canonical RLS source = SQL migrations |
| Storage | Private buckets; API authorizes user/membership/tenant/object/operation **before issuing** signed URLs; issued URL is bearer until expiry (identity not revalidated per download); tenant-scoped paths; no public exposure; no URL/secret leakage in logs |
| Audit | Append-only events (D-26/P6 baseline) **explicitly invoked via Audit Port from the Application Use Case** and persisted **in the same DB transaction** as the business mutation (§8.1); interceptor adds correlation/redaction/metadata only. P5 safeguards; IP/UA **NOT COLLECTED**; tenant-role update/delete denied |
| Deletion | **No tenant-facing hard-delete in Pilot.** Archive/restore is the lifecycle path; DB grants/policies deny physical delete on protected records for ordinary app paths; audit records immutable to tenant roles. Any future purge is separately approved/controlled, never a service-role escape hatch (§8.4) |

Web tier holds no privileged credentials and performs no authoritative checks (UI hiding ≠ authorization).

### 8.1 Audit atomicity design (explicit)

- Sensitive business operations **explicitly invoke an Audit Port** from the relevant Application Use Case (business meaning: *what* happened, actor, tenant, target, outcome).
- **Mandatory rule:** every business mutation in scope requires an Audit Event via the Audit Port. **No ordinary application path may execute a business mutation bypassing the Audit Port** — use-case templates require Audit Port invocation before commit; code review + integration tests (mutation-without-audit detection, rollback atomicity) enforce this. Direct repository/SQL writes outside use-cases are forbidden.
- Where mutation and audit share PostgreSQL (Pilot default), both are inserted in **one DB transaction**: commit = both durable; failure/rollback = neither durable. No fire-and-forget audit writes after commit.
- Presentation interceptors may enrich technical metadata (correlation ID, redaction pass, latency) but **must not be the sole mechanism** generating business audit events — an interceptor cannot infer business intent reliably and must never silently drop required events.
- Audit immutability is claimed only to the extent of actual controls: app APIs expose no update/delete; DB grants deny UPDATE/DELETE to tenant-facing roles; privileged/infra paths are separately controlled/audited (break-glass). No absolute/mathematically-guaranteed immutability claim.
- **Tests:** forced mutation failure rolls back audit row (and vice versa); duplicate/idempotent retry does not duplicate business+audit effects; redaction tests prove no secrets in audit metadata.

### 8.2 PostgreSQL / Supabase RLS access model (single Pilot path)

**Primary Pilot path (only):** `apps/api` → direct PostgreSQL via `pg` connection pool, **transaction-scoped** verified claims. PostgREST user-client is **not** the Pilot primary path (avoids dual-path drift); revisit only via separate approved decision.

1. **JWT validation (API, server-side):** verify Supabase access-token signature (JWKS), `iss`/`aud`/`exp`/`nbf`, and `aal` claim — `aal1` rejected, `aal2` required for Tenant Owner/Admin protected access; fail closed on any verification failure. Client-controlled flags ignored.
2. **Claim propagation (explicit mechanism):** inside each request transaction the API executes **both** statements before any tenant-scoped query:
   ```sql
   SELECT set_config('request.jwt.claims', '<verified claims JSON>', true); -- true = transaction-local
   SET LOCAL ROLE authenticated;
   ```
   RLS policies evaluate `current_setting('request.jwt.claims')` (sub/aal/role claims) + membership/tenant checks with `authenticated` role semantics — **enabling RLS alone proves nothing**; policies must be tested per table/view/function.
3. **DB login role & bypass prevention:** API pool connects as least-privilege login role `techmap_api` (**NOBYPASSRLS**, not table owner, not superuser). Normal request transactions downgrade with `SET LOCAL ROLE authenticated` and never `SET ROLE` to privileged/service roles. Direct grants to `techmap_api`/`authenticated` are minimal per-table (no blanket GRANT ALL); `search_path` fixed in pool config. Service-role DB credentials live in a **separate** controlled-privilege path (separate pool/credential, only for approved privileged operations) — never checked out for normal user requests. Any code path attempting privileged role escalation in user-context is a review/test failure.
4. **Connection-pool safety:** claims/role are set **transaction-locally only** (`set_config(..., true)` + `SET LOCAL`) and never session-level; locals clear automatically at transaction end. On checkout the pool validates clean state (no residual `request.jwt.claims`, role = login default); on release after error/rollback the connection is reset (`DISCARD`/pool reset) or destroyed if state is uncertain. Concurrent-request integration tests interleave tenants on a reused pool to prove no leakage.
5. **Privileged access isolated & denied by default:** service-role credentials exist only in the controlled server boundary (API privileged operations / future worker job administration if ever approved); never the normal user-request context, never in web/worker-client code, never for ordinary CRUD. Privileged ops require verified actor + explicit authz + explicit tenant/resource scope + validation + audit (§4.1 pattern).
6. **Why no service-role as normal context:** service-role bypasses RLS; using it per-request would nullify tenant isolation and make every bug a cross-tenant exposure.

**Required negative tests:** cross-tenant SELECT/INSERT/UPDATE/DELETE denial under user-context; missing/invalid/expired/aal1 JWT denial; unset-claims transaction denial; **`SET LOCAL ROLE authenticated` bypass attempts** (attempted privileged role switch / `techmap_api` direct-owner queries denied); **pool isolation:** concurrent interleaved transactions (different tenants) on reused connections, plus post-rollback and post-error checkout proving claims/role do not leak; service-role key absent from web bundles and ordinary request paths (static + runtime tests); views/functions/RPC + join-based access respects tenant scope. Rollback/error handling: any transaction error rolls back fully (locals cleared); failed checkout state checks destroy the connection rather than reuse it.

### 8.3 Session, browser/API boundary (explicit)

| Topic | Design (no invented numeric policies) |
|---|---|
| Browser session | Web uses Supabase Auth browser client with **publishable/anon key only**. Access token sent as `Authorization: Bearer` to API; API verifies server-side (§8.2). UI state is never authoritative |
| Token storage (chosen Pilot behavior) | **Access Token: in-memory only** (JS module/runtime state; attached as `Authorization: Bearer` per API call; lost on reload). **Refresh Token: httpOnly Secure SameSite cookie only**, set/read by `apps/web` server auth route handlers (BFF-style session broker on the web origin); browser JS never reads it. See lifecycle below |
| Renewal/invalidation | Silent refresh via provider flow before access-token expiry (BFF brokers refresh-token use); logout revokes refresh family + clears cookie; API re-validates membership status, role, and `aal2` on every protected request so downgrade/removal/suspension takes effect without waiting for token expiry |
| CORS | Exact origin allowlist (configured web origins only; no wildcard with credentials); preflight handled by API; origins per environment via config, never `*` in production-like envs |
| CSRF | Bearer-header auth (no ambient cookie credential) is the Pilot default → CSRF risk is primarily token-theft/XSS, mitigated above. **If** cookie-based auth is later selected, CSRF tokens + SameSite + origin checks become mandatory — separate approved decision |
| Transport | HTTPS-only browser↔API and API↔Supabase; HSTS at hosting layer; no mixed content |
| Web credentials | No service-role key, DB credentials, or signing secrets in web code/bundles (CI bundle scan + review) |
| Offline storage | IndexedDB (Phase 6, deferred in Pilot) must never store tokens/passwords/device secrets; outbox payloads exclude credentials |

### 8.3.1 Browser session lifecycle (explicit)

| Question | Pilot behavior |
|---|---|
| Where is Access Token stored? | **Memory only** in web JS runtime. Never `localStorage`, `sessionStorage`, cookies readable by JS, IndexedDB, or offline outbox |
| Where is Refresh Token stored? | **httpOnly + Secure + SameSite cookie** on the web origin, managed by `apps/web` server auth handlers. Browser JS cannot read it (XSS cannot exfiltrate it); never in IndexedDB/outbox/logs |
| How does session survive Reload? | Access token in memory is gone after reload; app shell on load calls the web BFF session endpoint, which validates the httpOnly refresh cookie server-side and mints a **fresh access token into memory**. No token is restored from persistent browser storage |
| How does Refresh work? | BFF/server handlers use the refresh token with Supabase Auth (rotation per provider) to obtain new access (+ possibly rotated refresh cookie); browser JS only receives the short-lived access token in memory. Refresh-token TTL/rotation numerics: OPEN (provider defaults verified at implementation gate, not invented here) |
| How does Revocation work? | Logout: BFF revokes refresh family with provider + clears cookie + drops in-memory token. Admin/risk revocation (role downgrade, member removal, suspension): API per-request revalidation (membership + role + `aal2`) denies immediately regardless of token possession; refresh thereafter yields no privileged access for removed principals |
| in-memory vs persistent storage | **In-memory access token:** XSS-exposure window limited to runtime memory + per-call headers; reload requires BFF re-mint (small UX cost, accepted). **Persistent JS-readable storage (`localStorage`): rejected** — any XSS reads long-lived refresh credentials. **httpOnly cookie refresh token:** JS-inaccessible, survives reload via BFF, revocable server-side — chosen balance. IndexedDB/offline outbox never holds tokens/secrets in any option |

**Rejected alternatives:** pure client-side Supabase session in `localStorage` (XSS-stealable refresh token); storing tokens in IndexedDB outbox (device-sharing/account-switch leakage). **Gate:** BFF cookie session flow + Supabase SSR/refresh semantics must be verified in isolated test project before Foundation sign-off; CSRF controls for the BFF cookie endpoints (SameSite + origin checks + token for mutating BFF routes) are part of that implementation (§8.3 CSRF row applies to cookie endpoints).

**Unresolved (not invented):** session lifetime, refresh-token rotation/TTL, recovery numeric policies, lost-factor recovery workflow — all OPEN until separately approved and technically specified.
**Implementation gate:** Supabase Auth compatibility (JWKS/aal claim shape, refresh/revocation semantics, RLS claim propagation with direct `pg`) must be **verified with tests in an isolated test project before Foundation sign-off** — provider capability is not proof.

### 8.4 No permanent deletion in Pilot (strengthened)

- No tenant-facing hard-delete capability (API routes, UI actions, and direct DB grants deny it for ordinary paths).
- Lifecycle = **archive/restore** only (per D-03 entity scoping; unspecified archive entities default-deny).
- DB grants/policies prevent ordinary application roles from physically deleting protected records; audit tables deny UPDATE/DELETE to tenant roles.
- Future retention/purge, if ever approved, is a separately controlled, audited, legally-reviewed capability — never an implicit service-role shortcut.
- **Tests:** same-tenant hard-delete denied (API + DB grant level); cross-tenant delete denied; archive→restore round-trip works for authorized roles; audit rows survive archive/restore of business records.

---

## 9. Worker and future Collector boundaries

### Worker (`apps/worker`) — future/deferred runtime boundary
- **Pilot scope:** Worker is a **documented boundary only** until an approved background-job use-case requires it. No runtime, queue, or sync-processing stub is built in Phase 1 to justify it (§6 scope rule).
- **Interaction model (when enabled):** private machine-authenticated **Internal API** per §4.1 — API creates mutation+audit+outbox atomically; Worker claims via Internal API (API leases atomically); Worker computes/external-IO only; Worker completes via Internal API; API validates + applies authoritative effects with audit.
- **Database access:** Worker holds **no broad DB credentials and no Supabase service-role access**. It cannot claim jobs by direct DB polling in the Pilot model; claiming is an API Internal-API operation under API-owned lease logic. (Direct-DB claiming was considered and rejected — §4.1 alternatives.)
- **Identity:** Worker service identity = executing actor; originating human/system principal persisted by API = initiating actor. Worker-supplied tenant/user/actor values are ignored/rejected if inconsistent with persisted job record.
- **Alternatives:** Redis/BullMQ (deferred: extra ops; only on evidence); shared use-case execution in Worker (rejected: duplicates authz/audit context); direct-DB worker (rejected: credential/RLS surface). API-internal timers rejected (not independent).
- Jobs (when enabled) are idempotent, lease-bounded, observable, tenant-scoped. Policy values (retry/lease/TTL) remain open until approved.

### Collector (future, `apps/collector`)
- Windows Service, customer-network or Compu Mob server per approved connectivity model; **outbound-only** authenticated HTTPS ingestion to `discovery-ingestion` API endpoints; machine identity separate from user JWTs.
- **Never** connects to PostgreSQL; holds no DB/service-role credentials; cannot change network-device configuration.
- Discovery observations land as **candidates requiring human review** (Engineer/IT Manager workflow in later phases); nothing auto-becomes canonical records.
- Monitoring/observed data stays in isolated adapters/modules; no premature microservices.

**PO approval required:** worker outbox choice (engineering proposal) + Collector boundary affirmation; Collector implementation itself is future-only.

---

## 10. Testing strategy

| Layer | Location | Must prove |
|---|---|---|
| Unit | Module `tests/unit` | Domain invariants, pure authz/audit-redaction rules, MFA-assurance policy logic |
| Integration (DB) | `tests/integration` | Real Postgres: constraints, RLS per tenant-scoped table (SELECT/INSERT/UPDATE/DELETE cross-tenant denial), missing/invalid context, audit immutability |
| Integration (API) | `tests/integration` + module tests | Authz independent of client tenant IDs, membership on every protected op, ID-substitution, P2/P3 escalation negatives, `aal1` rejection / `aal2` acceptance |
| Contract | `tests/contract` | OpenAPI generation stability, breaking-diff gate, web-client consumer compatibility |
| Security | `tests/security` | Storage issuance/expiry/leakage negatives, service-role boundary negatives, default-deny matrix |
| E2E | `tests/e2e` | Playwright critical journeys (login+MFA, tenant context, role assignment) against real API + test DB |

Rules: isolated test DB with synthetic data only (never Production); RLS/isolation suites are required checks once corresponding objects exist; evidence records commit SHA, env, commands, results, logs. Frameworks: Vitest (unit), supertest/Nest testing (integration), Playwright (E2E), GitHub Actions CI — per P1.

**Explicit required tests (correction pass):**

| ID | Test | Expected |
|---|---|---|
| T-API-IND-01 | API health + protected endpoint exercised with web app unavailable | API serves correctly standalone (independent deployability proven) |
| T-WRK-01 | Worker calls Internal API without machine credentials | 401/403; no job data returned |
| T-WRK-02 | Worker attempts to choose/alter tenant, initiating actor, or user ID in claim/complete | Rejected; API uses persisted job record only |
| T-WRK-03 | Job claim/lease contention, lease expiry, duplicate completion/replay | Single effective claim; idempotent completion; no duplicate effects |
| T-AUD-01 | Business mutation + required audit in one transaction; force rollback | Both roll back together; committed op always has required audit row |
| T-AUD-02 | Audit redaction suite | No passwords/tokens/OTPs/secrets in audit metadata |
| T-RLS-01 | RLS isolation suite (tables/views/functions/joins/grants) + concurrent pool interleaving | Cross-tenant denied; no claim leakage across pooled transactions |
| T-DEL-01 | Same-tenant hard-delete attempt (API + DB grant) | Denied; archive/restore path verified instead |
| T-DEL-02 | Cross-tenant delete attempt + audit-row update/delete attempt | Denied |
| T-MFA-01 | `aal1` rejection / `aal2` acceptance for Tenant Owner/Admin | `aal1` denied (fail closed); `aal2` allowed |
| T-SES-01 | Token refresh/revocation, role downgrade/member removal mid-session | Protected access re-evaluated; revoked/downgraded principal denied |
| T-SES-02 | CORS allowlist + HTTPS/origin checks, credentialed wildcard rejection | Only allowlisted origins accepted |
| T-STO-01 | Storage issuance authorization, expiry, leakage (URLs not in logs/audit) | Unauthorized issuance denied; expired/unissued use denied; no leakage |

---

## 11. Deployment independence and operational implications

**Runtime requirements (capability preservation, no provider selected):**

| Workload | Runtime need | Long-running process? |
|---|---|---|
| Next.js web (`apps/web`) | Node.js SSR-capable hosting or static+serverless functions; browser PWA runtime | No (request-scoped; preview/build jobs aside) |
| NestJS API (`apps/api`) | Long-running Node.js process/container recommended for predictable pooling, leases, and Internal-API availability (serverless variants would need separate approved design) | **Yes (assumed for Pilot topology decision)** |
| Worker (`apps/worker`, future) | Long-running Node.js process when enabled (claim/execute loops) | **Yes (when enabled)** |
| Collector (future) | Windows Service on customer/Compu Mob host | Yes (OS service, future) |

Exact Pilot hosting provider/region/topology remains an **operational decision before deployment** (see table below). P1 Vercel/Supabase direction remains provisional and does not automatically approve any new hosting configuration. No hosting changes are made by this proposal.

| Aspect | Implication |
|---|---|
| Independent deployability | `apps/api` runs standalone (Node process/container) without Next.js; contract/integration tests execute with web absent; web degrades to error states if API down (no direct-DB fallback — by design) |
| Hosting (Pilot) | Vercel + Supabase remains the *provisional Pilot direction*, but a long-lived API process and separate worker may not fit serverless-only assumptions. Pilot topology (e.g., container/Node hosting for api/worker + Vercel for web, or unified container platform) **requires explicit PO/ops confirmation** — not final Production hosting approval |
| Config/secrets | Per-app env schemas (`packages/config`); service-role key only in API/worker server runtimes; web receives public config only; secrets never in repo/logs/bundles |
| Observability | Shared correlation IDs web→API→DB/worker; structured logs with redaction; health/readiness endpoints per app; audit events are security records, not logs |
| Failure modes | API outage = web unusable for data ops (acceptable, explicit); worker outage = queued work delays visibly (outbox lag metric); DB is single shared Pilot system (backup/RLS evidence per ops baseline) |
| Cost/complexity | +1–2 runtimes vs Next.js-only. Accepted for client independence; mitigated by modular monolith (one API deployable, not per-domain services) |

---

## 12. P1 deviation and required Product Owner approval (governance)

### 12.1 What remains consistent with P1 (provisionally approved)
- Next.js + TypeScript frontend; Supabase PostgreSQL/Auth/Storage; PostgreSQL RLS + server-side authorization; PWA + IndexedDB durable outbox (planned); Vitest/Playwright/PostgreSQL integration tests/GitHub Actions; Vercel/Supabase as provisional Pilot direction (not final Production hosting).
- Modular-monolith principle (now inside the API instead of inside Next.js).
- All P2–P6, D-01/D-02/D-03/D-15a/D-22/D-24/D-26 decisions unchanged (§13).

### 12.2 What changes (material deviation)
| # | Change | Detail |
|---|---|---|
| C1 | **Backend extraction** | Previous P1 backend = "Next.js server-side route handlers/server actions + service layer". New direction = independent `apps/api` (NestJS REST) owning authorization/use-cases; web must not access DB |
| C2 | **New deployables** | `apps/worker` independent process; `apps/collector` future placeholder; per-app config/secrets/health |
| C3 | **Contract-first integration** | Versioned REST/OpenAPI + generated client replaces server-actions/RPC coupling |
| C4 | **Hosting topology open** | API/worker long-running processes may exit Vercel-serverless assumptions; Pilot hosting for api/worker needs confirmation |

### 12.3 Consequences
Positive: client independence, testable/enforceable security boundary, future Collector/other-client readiness. Costs: extra runtime(s), network hop, contract/versioning discipline, CI for multiple apps/packages.

### 12.4 Approval statement
**This deviation is NOT authorized by the previous P1 approval.** It requires **explicit Product Owner approval** of (a) independent-backend direction, (b) NestJS selection, (c) directory structure in §2, and (d) Pilot hosting topology for api/worker. Supabase Auth provider selection remains subject to implementation-time technical confirmation regardless. Until approval, status remains **PROPOSAL**.

---

## 13. Approved vs unresolved decisions

**Approved / preserved (do not reopen):** P1 provisional Pilot stack (with §12 deviation noted), P2 role-assignment scope, P3 IT Manager prohibition, P4 Sole Owner Recovery controlled process, P5 identifier safeguards, P6 D-26 accepted baseline, D-01 membership model, D-02 mandatory MFA direction, D-03 default-deny reviewed permissions, D-15a Pilot provisioning, D-22 no public API promise, D-24 canonical IDs, D-26 audit principles.

**Unresolved (explicitly not invented here):**
- PO approval of this proposal (NestJS, directory structure, hosting topology) — §12.4
- Supabase Auth implementation-time confirmation (`aal2` verification mechanism in API)
- Session lifetime/refresh/recovery numeric policies; lost-factor recovery operational policy
- Sole Owner Recovery engineering workflow details before enablement (feature may stay disabled)
- Worker queue scaling trigger (PostgreSQL outbox first; Redis/BullMQ only on evidence) + retry/SLA values
- Notification channels/SLAs, emergency/support-access workflow enablement, audit-export dataset/format/workflow (all disabled until approved)
- Audit retention/legal-hold/purge values; raw-identifier retention/deletion policy before Production
- Failed-login threshold/window/lockout numeric values
- IP/UA collection (default NOT COLLECTED)
- Production hosting/region/RPO/RTO (not Pilot blocker)
- PWA/IndexedDB offline sync (deferred beyond Phase 1), Worker runtime enablement, Collector implementation, Work Orders/Monitoring/Discovery features — all out of Phase 1 scope until separately approved (§6 of this correction)

---

## 14. Practical implementation sequence (after PO approval only)

1. **Approve** §12.4 items; confirm Pilot hosting for api/worker + Supabase project/env mapping.
2. **Monorepo tooling:** workspace setup, per-app env schemas, import-boundary lint, CI (lint/typecheck/unit) — no business code yet.
3. **Foundation slices in API:** identity-tenancy module (tenants/memberships/roles) with domain/application/ports/infrastructure/presentation; auth guard (JWT + `aal2` fail-closed); TenantContext pipeline; default-deny authz for implemented ops.
4. **Persistence:** Supabase migrations (schema + RLS canonical SQL), user-context DB access, contract tests for auth/tenancy endpoints.
5. **Audit baseline:** append-only writer + redaction + catalog for implemented actions (D-26/P6); P5 identifier handling.
6. **Web wiring:** `apps/web` consumes generated client only; login/MFA/tenant-context flows (§8.3); verify no service-role/DB credentials in bundles, CORS allowlist, token-storage rules. **PWA offline sync is deferred — not a Phase 1 task.**
7. **Storage boundary:** private buckets, API-authorized signed-URL issuance + security tests.
8. **Worker (deferred):** no runtime/stub in Phase 1. Implement transactional-outbox API pattern only as the documented boundary (§4.1); build Worker runtime only when an approved background-job use-case exists.
9. **Gates:** unit/integration/contract/security/E2E green; tenant-isolation + `aal1`/`aal2` evidence package; PO review before feature modules beyond Foundation.

No feature-module CRUD, Collector implementation, or public API work begins before the Foundation gate passes.

---

*End of proposal. Approved by Product Owner 2026-12-22 with mandatory implementation gates (see Status). Batch 1 implementation authorized within approved scope; deferred items remain out of scope.*
