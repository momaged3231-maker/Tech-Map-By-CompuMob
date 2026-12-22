# Batch 1 State Review

**Product:** TechMap by Compu Mob
**Status:** Working review of the code and documentation at commit `c66e0c1` (read-only; no repository file was modified by this review)
**Date:** 23 December 2026
**Author role:** Engineering reviewer, independent of the Batch 1 implementation
**Review scope:** All 90 files tracked in the repository at `c66e0c1` (43 code/config files, 47 markdown files), plus the GitHub Actions run history

---

## 1. Purpose and method

This report answers one question: what does the repository actually contain today, and what does that mean for the next batch of work?

Method: every tracked file was read at commit `c66e0c1` on `master` (22 December 2026). Claims below cite the file and line that support them. The CI conclusion is drawn from the Actions page, not from the workflow file. The test suite was **not** executed locally (see section 9), so nothing in this report is a claim about runtime behaviour that was not read in source.

This review does not evaluate the product specification. Product scope, tenancy model and business rules are recorded elsewhere in `Documentation/` and are treated as inputs here.

---

## 2. What Batch 1 delivers

A health-check foundation, built to the structure approved in ADR-P0-009.

| Area | What exists | Evidence |
|---|---|---|
| Workspaces | npm workspaces over `apps/*` and `packages/*`, single lockfile | `package.json:9-12` |
| API | NestJS 11 modular monolith, one module only, Clean Architecture layering | `apps/api/src/app.module.ts:10`; `apps/api/src/modules/health/{domain,application,infrastructure,presentation}` |
| API surface | `GET /api/v1/health` returning `{data, meta.requestId}`, URI versioning, CORS allowlist, Swagger at `/api/docs` | `apps/api/src/main.ts:12-29`; `health.controller.ts:16-23` |
| API config | zod-validated environment loader | `apps/api/src/config/env.ts:4-19` |
| Web | Next 15 App Router, one page that server-fetches API health and renders it | `apps/web/app/page.tsx`; `apps/web/lib/health.ts` |
| Shared packages | `@techmap/contracts` (envelope and health types), `@techmap/config` (web env schema) | `packages/contracts/src/index.ts`; `packages/config/src/index.ts` |
| CI | npm ci, typecheck, lint, build, unit, API e2e, PGlite DB tests, `npm audit --audit-level=high`, web/API integration script | `.github/workflows/ci.yml:15-23` |
| Database | One migration creating the `techmap_api` login role; a PGlite harness proving RLS mechanics on a synthetic fixture schema | `infrastructure/supabase/migrations/20261222110256_techmap_api_role.sql`; `tests/db/pglite-harness.mjs`; `tests/db/pglite.test.mjs` |
| Documentation | 16-document specification pack plus 30 review artifacts | `Documentation/` |

CI state at the reviewed commit: 11 workflow runs, all successful except run 1 (the initial scaffold `a9d38af`). Run 11 on `c66e0c1` passed in 1m 49s.

The layering is real, not cosmetic: the health module has a framework-free domain model (`modules/health/domain/health.ts:1-13`), an outbound port (`application/ports/health-prober.port.ts`), an adapter (`infrastructure/system-health.prober.ts`) and an HTTP controller. The deliberate exclusions are documented rather than hidden: Batch 1 has no business modules, no auth and no database schema, and `README.md:34-35` says so explicitly.

---

## 3. Verdict on the monorepo setup

The structure is the one the approved decision requires, and the dependency direction between web, API and shared packages is correct. Web never touches the database and holds no privileged key (`apps/web/lib/health.ts:4-7`). The API does not depend on the web. Contracts carry no business logic (`packages/contracts/src/index.ts:1-5`).

The gaps are in the seams that Batch 1 did not need yet: module-system alignment, environment loading, the error and validation pipeline, and any database access path. Those seams are exactly what the next batch crosses, which is why they lead section 4.

---

## 4. Defects that will bite

### D1. CommonJS API against ESM-only shared packages

`apps/api/tsconfig.json:4-5` compiles to CommonJS. `packages/contracts/package.json:5-13` and `packages/config/package.json:5-13` declare `"type": "module"` and export only `dist/index.js`.

It works today only because the API imports contracts with `import type` (`health.controller.ts:5`), which is erased at compile time. The first runtime import of a contracts value, for example `API_BASE_PATH` (`packages/contracts/src/index.ts:7`), makes the CommonJS build emit `require()` against an ESM package. Node 20, the `engines` floor (`package.json:7`), throws; Node 24, used by CI (`ci.yml:13`), tolerates it. The failure mode is therefore CI green with a broken local run, or the reverse.

### D2. `apps/api/.env` is never loaded

`.env.example:1` instructs copying the file to `apps/api/.env`. There is no `dotenv` and no `@nestjs/config` anywhere in the repository, and `loadApiEnv()` reads `process.env` only (`apps/api/src/config/env.ts:17`). Any value placed in `apps/api/.env` is silently ignored. Next loads `.env.local` for web on its own, so only the API half of the documented workflow fails, which makes it harder to notice.

### D3. No database access layer, and no recorded decision about one

There is no `pg`, no Supabase client, no ORM, no `DATABASE_URL` in the schema or in `.env.example`, and no data-access choice anywhere in the 16 specification documents. The stack documents name PostgreSQL and Supabase only (`Documentation/03-ARCHITECTURE.md:15-16`).

This is the largest unrecorded engineering decision before business modules. It determines transaction handling, how the Audit Port rule is enforced in the same transaction (`Documentation/Review/Phase-1-Foundation/MULTI_APP_ARCHITECTURE_DECISION_PROPOSAL.md:281-284`), and how per-request RLS claims are set.

### D4. The documented error contract is not implemented

`ApiErrorEnvelope` is defined (`packages/contracts/src/index.ts:14-21`) and required by `Documentation/06-API_CONTRACT.md:42-52`. There is no exception filter, no global validation pipe and no request-id middleware: `app.module.ts` imports only `HealthModule`, and `main.ts` registers no filters or pipes. Nest therefore returns its default `{statusCode, message, error}` shape, and the request id is generated ad hoc inside the health controller (`health.controller.ts:18-21`). The first business module will break the approved contract.

---

## 5. Smaller findings

| ID | Finding | Evidence | Consequence |
|---|---|---|---|
| S1 | e2e jest mapper resolves outside the repo | `apps/api/test/jest-e2e.json:10` maps to `<rootDir>/../packages/contracts/src/index.ts` with `rootDir: ".."` (= `apps/api`), which lands on `apps/packages/...`; the unit config is correct (`jest.config.cjs:9`) | Latent: harmless only while no e2e test imports a contracts symbol |
| S2 | `parseCorsOrigins` implemented twice, with different signatures | `apps/api/src/config/env.ts:21-26` (requires a string) and `packages/config/src/index.ts:18-24` (handles undefined); the API does not depend on `@techmap/config` | Two sources of truth for one rule, already diverged |
| S3 | Env naming drift | API schema accepts `SUPABASE_ANON_KEY` (`config/env.ts:12`, unused); `.env.example:13` and the Batch 2 design use `SUPABASE_PUBLISHABLE_KEY` | A configured key would be silently ignored |
| S4 | Health payload shape declared twice | `packages/contracts/src/index.ts:23-27` and `modules/health/domain/health.ts:2-6` | Drift risk between domain and contract |
| S5 | Health is liveness only | `SystemHealthProber` always returns ok (`system-health.prober.ts:8-10`) | A deploy check reports healthy while the database is down |
| S6 | Migrations are not reproducible | One SQL file; no runner, no `supabase/config.toml`, no db script (`package.json:13-25`), no rollback; applied by hand (`BATCH2_SUPABASE_ENVIRONMENT_RECORD.md:34`). `04-DATA_MODEL.md:81-85` requires a recovery strategy per migration | Nobody else can reproduce the environment; the role is created without a password (`...techmap_api_role.sql:10`), so nothing can connect as `techmap_api` yet |
| S7 | CI can fail for reasons unrelated to code | `npm audit --audit-level=high` (`ci.yml:22`) with no dependency-update automation, 747 packages, and no format check despite prettier being installed | Unrelated red builds over time; run 2 was an audit-remediation commit |
| S8 | Redundant work in CI | `test:integration:web-api` runs a full `build` after build already ran (`package.json:24`, `ci.yml:18`) | Slower pipeline, no correctness impact |
| S9 | Node version drift | CI uses 24 (`ci.yml:13`), `engines` says >=20 (`package.json:7`), `packageManager` pins npm 11.16 which needs Node >=20.17, no `.nvmrc` | A Node 20.0 laptop cannot run the pinned npm |
| S10 | Web has no test harness | `apps/web/package.json:11` makes `test` a duplicate typecheck; the only web verification greps homepage HTML (`tests/integration/web-api.mjs:65-68`); no Playwright anywhere though ADR-P0-009 lists it | UI work in Phase 2 has no automated safety net |
| S11 | No localisation requirement | No i18n, RTL or Arabic requirement in any of the 16 documents | A UI built without it is expensive to reverse for an Arabic-speaking customer base |

---

## 6. What is missing before business modules

The repository already contains the gate that answers this. Two documents disagree if read in the wrong order: `Documentation/Review/MVP_IMPLEMENTATION_READINESS.md:12-15` concludes the pack is not ready and no domain is READY, while `Documentation/Review/Decision-Workshop/PHASE0_FINAL_CLOSURE_MATRIX.md:84` is the later reconciliation and records 17 items resolved, 0 open product-owner decisions left before Phase 1, and 13 engineering-readiness items outstanding. The closure matrix is the current state.

Open Phase 1 blockers, by matrix row:

1. **D-02 session and recovery policies** (row 26, OPEN). Session lifetime, refresh behaviour and account recovery. Blocks auth implementation and is a product-owner decision.
2. **A usable isolated test environment** (row 24). The project `gfcctsfgadsupekbkwfe` exists with asymmetric ES256 keys, but the three synthetic users were inserted directly in SQL and cannot sign in, and no secret key for that project is available locally (`BATCH2_SUPABASE_ENVIRONMENT_RECORD.md:30-47`).
3. **Tenant isolation implemented and evidenced on real PostgreSQL** (row 25). Currently proven only on a synthetic PGlite fixture, with two tests explicitly skipped as unprovable there (`tests/db/pglite.test.mjs:208,210`).
4. **D-28 onboarding flow** (row 27), plus the engineering prerequisites in section 4: data-access layer, migration runner, error and validation pipeline, and the Audit Port skeleton.

Batch 2 (Supabase Auth plus BFF) is designed in full (`BATCH2_SUPABASE_AUTH_BFF_PREPARATION.md`, 182 lines), including AAL2 for Tenant Owner and Admin and the memory-only access token. That document is explicit that implementation must not start with login and guards until the environment exists (`:179`).

D-04 to D-13 and D-16 to D-28 remain open but block Phase 2 onward, not Phase 1.

---

## 7. Product-owner decisions still required

| ID | Decision | Why it blocks |
|---|---|---|
| D-02 remainder | Session lifetime, refresh, account recovery values | Auth cannot be implemented without them (`PHASE0_FINAL_CLOSURE_MATRIX.md` row 26) |
| Environment | Provide the Supabase test project secret key locally, or create the three synthetic users in the dashboard | Blocks every provider-dependent proof in Batch 2 (`BATCH2_SUPABASE_ENVIRONMENT_RECORD.md:47`) |

A third item needs confirmation rather than decision: the environment record states that the Supabase testing project held 26 unrelated tables (customers, leads, campaigns, `router_*`, `knowledge_*`, reports, `audit_logs`), all with 0 rows and RLS disabled on all of them, and that they were dropped as authorised destructive preparation (`BATCH2_SUPABASE_ENVIRONMENT_RECORD.md:9,21-23`). All were empty, so the risk is low, but the owner should confirm that project was not intended to hold another product's schema.

---

## 8. Documentation consistency

The specification pack is internally coherent on the properties that matter most: tenant isolation is enforced at database and server layers, not in the UI; Documented, Observed and Simulated information never merge; an IP address is not proof of reachability; diagrams reference canonical records; discovery candidates need human review. These are consistent across the charter, the PRD, the data model and the ADR register.

The inconsistencies are the ones already catalogued in `DOCUMENTATION_CONSISTENCY_AUDIT.md` and tracked as D-01 to D-28. No new contradiction was found in this review.

---

## 9. What this review did not verify

- **The test suite was not executed.** The dependency install did not complete inside the review environment's per-command limits, so every claim about code behaviour is a source-reading claim, not a run result. Reproducing it takes about two minutes: `npm ci && npm run typecheck && npm run lint && npm test && npm run test:api:e2e && npm run test:db`.
- **No write access was used.** No branch, commit, key or account was created during this review.
- **CI conclusions** come from the Actions page at the time of review, not from a local reproduction.

---

## 10. Recommended next slice

A slice that needs no product decision and that Batch 2 depends on anyway:

1. Load `apps/api/.env` in the existing zod env loader.
2. Align the module system so a runtime import of `@techmap/contracts` from the API works.
3. Add the error filter, the global validation pipe and request-id middleware, and remove the ad hoc request-id generation from the health controller.
4. Split health into liveness and readiness, structured so a PostgreSQL dependency drops in later without redesign.
5. Fix the e2e jest mapper, the duplicated `parseCorsOrigins`, and the env key naming drift.

This makes Batch 2 (auth and BFF) and Batch 3 (tenant, membership, RLS) mechanical, and it does not require any open decision to be settled first.
