# Tech Stack Recommendation

**Date:** 2026-12-21 (P1 synchronization 2026-12-21)
**Status:** P1 — **PROVISIONALLY APPROVED (Pilot stack recommendation)** by Product Owner. Not final Production hosting approval. No scaffolding/install performed.
**Inputs:** `02-PRD.md`, `03-ARCHITECTURE.md`, `04-DATA_MODEL.md`, `05-SECURITY_RBAC.md`, `07-OFFLINE_SYNC.md`, `09-TEST_STRATEGY.md`, `11-OPERATIONS_RELEASE.md`, D-02 (APPROVED WITH CONDITION), F-29 repository identity/baseline.

**F-29 status (corrected):** Repository strategy is **RESOLVED — Monorepo** (existing private `Tech-Map-By-CompuMob` repo contains both Documentation and application; separate application repository NOT REQUIRED). No application scaffold exists yet because stack and directory structure have not been approved.

**P1 scope note:** Provisional approval applies to the recommended Pilot stack below. This is not final Production hosting approval. Mandatory MFA for Tenant Owner/Admin still requires configuration and test evidence (provider capability is not proof). Directory structure, CI/dev/test environments, and provider/hosting production decisions remain pending as specified.

## 1. Recommendation summary

| Layer | Recommended | Viable alternative (max 1) |
|---|---|---|
| Frontend/app framework | **Next.js (React, TypeScript, App Router)** | Remix (React, TypeScript) |
| Backend/API | **Next.js server-side route handlers/server actions + service layer** (modular monolith) | Same frontend with separate Node/TS API service (NestJS/Fastify) only if team scale requires |
| Database | **PostgreSQL via Supabase managed Postgres** | Managed PostgreSQL (Neon/RDS/Azure PG) without Supabase |
| Auth + mandatory MFA | **Supabase Auth** (managed) — confirms D-02 direction, subject to PO stack/provider confirmation (F-29 stack compatibility condition) | Auth0 (managed) with PostgreSQL app DB |
| RLS / tenant isolation | **PostgreSQL RLS + server-side membership enforcement** (Supabase-native fit) | PostgreSQL RLS with custom app DB + custom auth integration |
| Object storage | **Supabase Storage (private buckets, signed/server-mediated access)** | S3-compatible storage (AWS S3/Azure Blob/MinIO) with app-managed signed URLs |
| Offline PWA / durable sync | **PWA (service worker + manifest) + IndexedDB outbox** (Dexie/idb) + server idempotency endpoints | Same pattern with Workbox + custom sync worker |
| Hosting/deployment | **Vercel (app) + Supabase (DB/auth/storage)** for Pilot; revisit at production gate | Azure/AWS containerized deployment + managed Postgres |
| Testing/CI | **Vitest/Jest (unit), Playwright (E2E), Postgres integration tests, GitHub Actions CI** | Same stack with alternative CI runner |

**Recommended default (single stack):** Next.js + TypeScript + Supabase (Postgres + Auth + Storage + RLS) + PWA/IndexedDB outbox + Vercel/GitHub Actions.

## 1.1 Focused comparison (evidence-based)

| Concern | Recommended: Next.js + TS + Supabase | Alternative: Next.js/TS + Managed PG + Auth0 + S3-compatible |
|---|---|---|
| Mandatory MFA for Tenant Owner/Admin | Supabase Auth supports MFA capabilities, but **provider capability is not proof** our intended configuration satisfies the security requirement. Must be verified/configured and tested for Owner/Admin mandatory enforcement. | Auth0 has strong MFA/policy features, but same rule applies: configuration + test evidence required. |
| Tenant isolation + PostgreSQL RLS | PostgreSQL RLS is native fit; Supabase integrates DB/Auth context. Still requires app-side membership enforcement and isolation tests. | PostgreSQL RLS also native; integration with Auth0/app context is manual. |
| Server-side authorization | Next.js server boundaries support centralized enforcement; must not rely on UI checks. | Same with Next.js; separate API can make boundary explicit but adds ops. |
| Storage isolation | Supabase Storage private buckets + signed/server-mediated access can fit; bucket policies must be verified. | S3-compatible private buckets/presigned URLs fit; policy/IAM must be verified. |
| Offline PWA + durable sync | Same browser pattern (service worker + IndexedDB outbox + idempotent server). Not vendor-specific. | Same. |
| Audit-event integrity | DB append-only design + service-controlled inserts required in both; not automatic by vendor choice. | Same. |
| Operational complexity/deployment | Lower Pilot ops (managed integrated services). | Higher integration/ops overhead. |
| Future Discovery Collector integration | Collector remains separate Windows service later; both options can expose authenticated ingestion APIs. No lock-in advantage decisive. | Same. |

**Evidence rule:** vendor feature lists are not acceptance evidence. Security requirements are satisfied only by approved configuration + tests + audit evidence.

## 2. Why this fits TechMap

- Matches existing architecture baseline (`03-ARCHITECTURE.md` §3 mentions Next.js/Supabase/PostgreSQL) and D-02 direction (managed auth such as Supabase Auth).
- PostgreSQL supports RLS, constraints, transactions, and audit-friendly relational modeling required by PRD/04/05.
- Supabase provides managed Postgres/Auth/Storage with RLS integration, reducing Pilot operational load.
- Next.js supports server-side authorization boundaries and PWA-capable web delivery.
- Modular monolith fits `03-ARCHITECTURE.md` ("Prefer a modular monolith for the initial product...").

## 3. Option comparison

### A. Frontend / app framework
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Next.js + TS (recommended)** | Strong SSR/server boundary for authz; PWA support; team-common | Server-side checks easy to centralize; must avoid leaking secrets to client bundles | Framework conventions change; SSR complexity | Medium: React/TS portable; Next-specific routing/actions have migration cost |
| Remix + TS | Good web fundamentals, server loaders/actions | Similar server-boundary strengths | Smaller ecosystem/team familiarity risk | Medium |

### B. Backend/API architecture
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Next.js server + service layer (recommended)** | Matches modular monolith; low ops overhead | Single place for authz/idempotency/audit enforcement | Can become tangled without module boundaries | Low-medium; service layer can be extracted later |
| Separate NestJS/Fastify API | Cleaner service boundary | Clear API perimeter | More infra/ops for Pilot | Low migration risk, higher initial cost |

### C. Database
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Supabase managed PostgreSQL (recommended)** | Native fit with RLS/auth/storage | RLS/policies/constraints support tenant isolation; managed patching | Vendor/platform coupling; need migration discipline | Medium; PostgreSQL portable, Supabase-specific features less so |
| Managed PostgreSQL (Neon/RDS/Azure PG) | Strong Postgres portability | Same DB security model; more integration work | Must assemble auth/storage/RLS integration | Lower platform lock-in, higher integration effort |

### D. Managed auth + mandatory MFA
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Supabase Auth (recommended, D-02 direction)** | Meets managed-auth requirement; MFA support to be confirmed for required roles/flows | Centralized session/MFA/recovery; must verify mandatory MFA for Tenant Owner/Admin in Pilot | Feature/config constraints depend on plan; exact fit subject to stack/provider confirmation (D-02 condition) | Medium; auth migrations are sensitive |
| Auth0 | Mature enterprise MFA/auth | Strong MFA/policy features | Added cost/integration complexity | Medium-high vendor lock-in |

### E. RLS / tenant isolation
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Postgres RLS + server-side membership enforcement (recommended)** | Directly satisfies 03/05 requirements | Defense in depth; reduces accidental cross-tenant reads | Requires careful policy/testing discipline | Low; RLS is PostgreSQL-native |
| App-only authorization (no RLS) | Simpler initially | Unacceptable risk for TechMap tenant isolation | One bug can leak data | N/A (not recommended) |

### F. Object storage
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Supabase Storage private buckets (recommended)** | Fits private attachments/drawings + signed access | Private-by-default, server-mediated access possible | Need policy review and malware-scan strategy | Medium |
| S3-compatible storage | Flexible/portable | Mature controls; more setup | More integration work | Lower lock-in |

### G. Offline PWA / durable sync
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **PWA + IndexedDB outbox + server idempotency (recommended)** | Directly matches PRD/07 | Local data must be tenant/user partitioned; no secrets in local storage | Conflict handling complexity; browser storage quotas | Low; browser-standard patterns |
| Workbox-heavy custom SW | Powerful caching | More SW complexity/risk of stale sensitive data | Harder debugging | Low-medium |

### H. Hosting / deployment
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Vercel + Supabase (recommended for Pilot)** | Fast Pilot delivery, managed ops | HTTPS/managed platform; must configure env secrets/isolation | Region/vendor constraints; production gate review needed (D-14) | Medium |
| Azure/AWS managed stack | Enterprise control | Strong network/control options | Higher ops overhead now | Lower-medium depending choices |

### I. Testing / CI
| Option | Fit | Security implications | Limitations | Lock-in/migration risk |
|---|---|---|---|---|
| **Vitest + Playwright + integration tests + GitHub Actions (recommended)** | Covers unit/integration/E2E/CI | Supports tenant-isolation negative tests and release gates | Requires real test DB setup | Low |
| Alternate runners/frameworks | Equivalent | Equivalent if gates preserved | Migration effort only | Low |

## 4. Security implications (must hold regardless of stack)

- Tenant isolation enforced in DB (RLS/policies/constraints) and server-side authz.
- Mandatory MFA for Tenant Owner/Admin from Pilot (D-02).
- No secrets/tokens/passwords in client bundles or local storage.
- Audit events append-only; no tenant-role modification/deletion.
- Private storage, signed/server-mediated access, file validation.
- Idempotent sync mutations and conflict handling per approved rules.

## 5. Main limitations / risks

- Supabase/Vercel convenience increases platform coupling (acceptable for Pilot if portability is managed).
- Auth provider must be confirmed to satisfy mandatory MFA and session controls needed by D-02/D-26.
- Offline sync/conflict resolution is product-complex, not just library-complex.
- Monorepo direction is RESOLVED. P1 provisionally approves the recommended Pilot stack (not final Production hosting approval). No application scaffold exists yet because directory structure is not approved. Provider configuration/MFA evidence and production hosting decisions remain pending.

## 6. Technical recommendations vs Product Owner decisions

**Technical recommendations (engineering):** Next.js+TS modular monolith; PostgreSQL+RLS; PWA/IndexedDB outbox pattern; Vitest/Playwright/GitHub Actions; service-layer contract enforcement.

**Requires Product Owner decision/confirmation:** final auth provider confirmation (D-02 condition, stack compatibility), hosting/region/compliance constraints (D-14, pre-production), any budget/vendor constraints, and acceptance of Pilot vendor lock-in tradeoff. Repository strategy is already RESOLVED (Monorepo; separate app repo NOT REQUIRED).

**Not a PO decision request:** repo strategy (already resolved) and internal engineering implementation details.

## 7. No implementation statement

No packages installed. No scaffold created. No schema/migration/config changes made. No application directories created.
