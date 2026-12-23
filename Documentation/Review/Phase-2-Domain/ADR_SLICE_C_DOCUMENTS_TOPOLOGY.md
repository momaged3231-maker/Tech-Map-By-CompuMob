# ADR: Phase 2 slice C, documents and topology

**Status:** Taken by the build on 2026-12-23, pending product-owner review. Each
decision is revisitable.
**Scope:** PRD-DWG-001 to 006, document storage, document links, diagrams, nodes and
edges, plus the D-03 remainder for documents and diagrams.

---

## ADR-P2-009 — Documents go through the API, and the bucket stays private (PRD-DWG-001, 006)

**Decision.**

- The browser uploads to the API, never to storage. `POST /v1/documents` is
  multipart, and the API checks the size, the declared type against an allowlist,
  and the first bytes against that type before anything is stored. A file renamed
  from something else does not pass as a PDF.
- The object path is derived: `tenant_id/document_id`. The caller cannot name a
  path, so there is no traversal and no way to address another tenant's object. The
  database enforces the same shape with a check constraint.
- `documents` is the only route to an object. A download is a signed URL that lives
  sixty seconds, issued after the permission check, so a copied link dies quickly
  and the bucket never becomes readable.
- The service-role key is read by one adapter and nowhere else; it is never
  returned, logged or sent to a client. Absent it, uploads answer 503 and every
  other endpoint keeps working.

**Alternative rejected: a signed upload URL handed to the browser.** It is the usual
Supabase pattern, but it moves validation to the client: the browser can then write
whatever the bucket policy allows, and the API learns about the file only
afterwards. PRD-DWG-001 says "within configured limits and allowed formats", which
is a server-side statement.

**Alternative rejected: a public bucket.** PRD-DWG-006 and 05-SECURITY_RBAC §7 both
say private by default.

**Alternative rejected: storing bytes in Postgres.** Simple, but it puts binary
payloads in every backup and rules out a CDN or a range request later.

**Consequence accepted.** An upload that commits the row but fails before the
storage call rolls back cleanly; the reverse order (object stored, commit failed)
can leave an orphan object. There is no delete path to sweep it in this slice, so a
sweeper job is a real follow-up rather than a nice-to-have.

---

## ADR-P2-010 — A document link has exactly one target (PRD-DWG-002)

**Decision.** `document_links` carries `asset_id` and `site_id`, both nullable, with
`num_nonnulls(asset_id, site_id) = 1`, two composite foreign keys to `assets` and
`sites` (each carrying the tenant), and partial unique indexes so the same document
cannot be attached twice to the same thing. A document can be attached to many
things; each row is one attachment.

**Alternative rejected: a polymorphic `target_type` + `target_id` pair.** It cannot
carry a foreign key, so a link can point at a deleted or another tenant's row and
nothing refuses it.

---

## ADR-P2-011 — Topology is a graph over canonical records, documented only (PRD-DWG-003 to 005, ADR-0005)

**Decision.**

- A diagram belongs to a site. A node belongs to one diagram, may reference an
  asset, and is otherwise an annotation.
- An asset reference must be an asset of the diagram's site: the API refuses a node
  that points at another site's asset, so a diagram cannot quietly mix two sites.
- An edge connects two nodes of the same diagram, cannot be a self-loop, and the
  same pair cannot be connected twice with the same kind. Both ends are enforced by
  composite foreign keys, not by a service check alone.
- Provenance is constrained to `documented` on all three tables. That is the
  documented-only rule from the brief expressed as a constraint: an observed or
  simulated overlay needs a new migration and a design, and cannot slip in through
  an insert.
- Pages are a `page_number` on nodes and edges rather than a pages table. It is the
  smallest thing that supports a multi-page drawing; a pages table waits until
  uploaded source drawings need to be registered page by page.

**Alternative rejected: one JSON blob per diagram.** Easy to draw, but then the
graph has no referential integrity, cannot be queried ("which diagrams show this
asset"), and cannot be audited per element.

**Alternative rejected: separate observed and simulated overlay tables now.** No
overlay has been designed, no collector exists, and inventing two more tables would
be scope beyond the PRD.

---

## ADR-P2-012 — Document and diagram permissions (D-03 remainder)

**Decision.** Documents and diagrams take the ADR-P0-011 rows unchanged.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-014.

---

## What is still missing for a usable v1

Stated here so it is visible in the repository, not only in a message.

1. **Networks, network segments, VLANs and connections** (PRD-NET-001, 003, 004,
   005). Nothing exists yet. D-08 (endpoint model for patch panels, wall outlets,
   switch ports, wireless links) is open, which is why this was not guessed at.
   This is the largest remaining hole and the natural next slice.
2. **Work orders and maintenance records** (PRD-OPS-001, 002). No tables. The state
   machine, assignment model and SLA fields are listed as open in 04-DATA_MODEL §4.
3. **Asset category and extensible technical attributes** (PRD-AST-005). Assets have
   manufacturer, model, serial and notes, but no category and no custom attributes.
   A controlled vocabulary is needed before the columns mean anything.
4. **Archive and restore** (D-09, PRD-OPS-004). Every table has no DELETE by design,
   but nothing can be archived either, so an asset that is retired stays in every
   list.
5. **Offline PWA and the outbox** (PRD-OFF-001 to 007). No idempotency ledger, no
   sync batches, no local store. 07-OFFLINE_SYNC describes it; none of it is built.
6. **Reports and exports** (PRD-RPT-001, 002). Formats are explicitly OPEN in the
   PRD.
7. **Membership administration** (PRD-RBAC-003). Roles are enforced but cannot be
   assigned in the product: memberships exist only through SQL.
8. **Asset search** (PRD-AST-001). Lists filter by site only; there is no search
   endpoint.
9. **Storage limits were not readable from the build environment.** The API enforces
   25 MiB and the MIME allowlist in `packages/contracts`; the live bucket must be at
   least as permissive, and that has to be checked against the project settings.
10. **Orphan objects.** No delete path exists, so an object stored before a failed
    commit cannot be swept yet.

## Verification

- `tests/db/migrations.test.mjs`: tenant isolation for documents and topology; the
  storage path shape refused when a caller supplies a path; a link with no target,
  two targets, a foreign asset or a duplicate all refused; topology provenance
  refused when not `documented`; an edge across diagrams, a self-loop and a
  duplicate pair refused; no DELETE grant on any new table.
- `apps/api/src/modules/documents/application/*.spec.ts`: the upload policy (size,
  type, content signature, text sniffing), permission denial before storage or the
  database, the derived storage path, a storage failure rolling the row back with no
  audit event, and a download that requires the permission check.
- `apps/api/src/modules/topology/application/diagram.service.spec.ts`: permission
  denial, a node pointing at another site's asset refused, self-loop and cross-
  diagram endpoints refused, audit on every mutation.
- `infrastructure/supabase/scripts/verify.mjs`: covers all nineteen tables.
