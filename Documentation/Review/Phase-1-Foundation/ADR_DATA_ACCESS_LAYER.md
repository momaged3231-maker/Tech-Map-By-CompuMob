# ADR — Data Access Layer for the TechMap API

**Product:** TechMap by Compu Mob
**Status:** Proposed (engineering decision, recorded 23 December 2026)
**Scope:** How `apps/api` talks to PostgreSQL. Does not change any product decision.
**Authority:** `06-API_CONTRACT.md` and ADR-P0-006 (D-22) leave internal transport and implementation details to engineering. This ADR records one of those details so the next reader does not have to re-derive it.

---

## 1. Context

The approved architecture makes PostgreSQL row-level security the second line of tenant isolation, with the API deriving tenant context from a verified session and applying it per transaction (`Documentation/Review/Phase-1-Foundation/MULTI_APP_ARCHITECTURE_DECISION_PROPOSAL.md` §8.2). The PGlite harness already proves the mechanism works: `SET ROLE techmap_api`, `set_config('request.jwt.claims', ..., true)`, `SET LOCAL ROLE authenticated`, then policy evaluation (`tests/db/pglite-harness.mjs:107-130`).

Two further approved rules constrain the data layer:

1. Every business mutation emits an audit event through the Audit Port **in the same database transaction** as the mutation (`MULTI_APP_ARCHITECTURE_DECISION_PROPOSAL.md` §8.1). The application, not a framework hook, decides where a transaction begins and ends.
2. No permanent deletion in Pilot (D-15a, `MULTI_APP_ARCHITECTURE_DECISION_PROPOSAL.md` §8.4). The data layer must not expose a delete path by default.

Nothing in the repository currently chooses a data layer. There is no `pg`, no ORM and no Supabase client in `apps/api/package.json`, and no `DATABASE_URL` anywhere.

## 2. Options considered

| Option | Why it was considered | Why it was not chosen |
|---|---|---|
| Prisma | Typed client, migrations, wide adoption | Its connection and transaction model hides the exact `SET LOCAL` sequence the RLS design depends on. Session-level role and claim handling becomes an escape hatch to raw SQL, so the typed layer and the security-critical layer diverge. Its migration engine would also own the migration story this batch is asked to make explicit and reproducible. |
| Drizzle | Typed query builder close to SQL, migrations | Closest of the ORM options and a reasonable future addition. Rejected for now because it adds a schema-definition layer that duplicates the SQL migrations that are the canonical source (`infrastructure/supabase/README.md:3`), and because RLS policies, grants and `SET LOCAL` still have to be written as raw SQL alongside it. |
| Supabase JS client | Already the platform, less code | It is a PostgREST client. It cannot express `SET LOCAL ROLE`, per-transaction claims, or multi-statement transactions, and the approved model requires the API to own all of those. Using it would move the security boundary into PostgREST configuration. |
| Kysely | Typed SQL without a schema DSL | Viable, but the benefit over `pg` only appears once there are many queries. There are none yet, and it still needs the same transaction wrapper. |
| **node-postgres (`pg`) with a thin unit of work** | Direct control of connection, transaction, role and claims; no schema duplication; the transaction boundary is explicit and visible in code review | Hand-written SQL and mapping. Accepted: the schema is small and every table is security-relevant, so explicit SQL is a review advantage rather than a cost. |

## 3. Decision

`apps/api` uses `pg` (node-postgres) with a connection pool and a single unit-of-work abstraction that owns every database interaction:

- `withTenantContext(claims, fn)` opens a transaction, sets `request.jwt.claims` transaction-locally, issues `SET LOCAL ROLE authenticated`, runs `fn(client)`, then commits or rolls back and releases the client.
- Application use cases receive a client scoped to that transaction. They never acquire a pool connection themselves, so a query cannot escape the tenant context.
- The Audit Port writes through the same client, which is what makes the same-transaction rule enforceable rather than aspirational.
- No generic `delete` helper is provided, matching the Pilot rule against permanent deletion.

Migrations stay plain, numbered SQL executed by a small runner (see the accompanying runner and `infrastructure/supabase/README.md`), so the SQL files remain the canonical definition of schema, policies and grants.

## 4. Consequences

- Typed rows are hand-written interfaces per table. Acceptable at this size; a type generator can be added later without changing the runtime model.
- Every query must be written by hand. The trade is deliberate: tenant-scoped SQL is reviewed line by line.
- Adding Drizzle or Kysely later remains possible **on top of** the same unit of work, because the transaction and claim handling live outside the query builder. This decision does not foreclose it.
- The pool must be sized for the Supabase pooler in transaction mode (port 6543), which forbids session-level state. This is a further reason the claims are set with `set_config(..., true)` and `SET LOCAL`, never at session scope.

## 5. Evidence checked against the documents and the code

- `Documentation/04-DATA_MODEL.md` §3 invariants 1, 2 and 10 require tenant ownership enforced by database constraints and policies and forbid trusting a client-supplied tenant id. Raw SQL policies satisfy this directly.
- `Documentation/05-SECURITY_RBAC.md` §3 makes RLS defence in depth, not a substitute for server authorization. The unit of work keeps both: the API decides, the database enforces.
- `Documentation/06-API_CONTRACT.md` §2 to §6 require idempotency and optimistic concurrency tokens. Both are easier with explicit transactions than with a client that batches implicitly.
- The PGlite harness proves the mechanism on a synthetic schema. It does not prove pool isolation, which stays open (row 25 of `PHASE0_FINAL_CLOSURE_MATRIX.md`).
- Nothing found in the documents or the code argues against this choice. The one genuine counter-argument, developer ergonomics with hand-written SQL, is recorded in section 4 rather than hidden.

## 6. What would change this decision

- A measured need for a typed query builder once the asset and network domains exist.
- A requirement to run on an edge runtime where `pg` sockets are unavailable.
- Proof from real-pool testing that per-transaction claims are insufficient, which would move the problem into connection management rather than the query layer.
