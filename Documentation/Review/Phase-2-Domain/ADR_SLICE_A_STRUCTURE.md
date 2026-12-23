# ADR: Phase 2 slice A, projects, sites and locations

**Status:** Taken by the build on 2026-12-23, pending product-owner review. Each
decision below is revisitable: nothing here is load-bearing for data already
written, and each one names what it would cost to change.
**Scope:** D-20 (project and site relationship), D-05 (location hierarchy), and the
D-03 remainder for projects and locations.

---

## ADR-P2-001 — A site belongs to one customer and is linked to projects many-to-many (D-20)

**Context.** 04-DATA_MODEL.md §2 says projects may associate to multiple sites for
the same customer, and lists `project_sites` as the explicit many-to-many
association; invariant 3 requires the project customer and every associated site
customer to match. D-20 asks whether a project may only link sites of the same
customer, and how that is enforced.

**Decision.** A project belongs to exactly one customer. A site belongs to exactly
one customer (already true since the previous slice). The two are joined through
`project_sites`, which carries `(project_id, customer_id, site_id, tenant_id)` and
holds two composite foreign keys:

- `(project_id, customer_id, tenant_id)` → `projects (id, customer_id, tenant_id)`
- `(site_id, customer_id, tenant_id)` → `sites (id, customer_id, tenant_id)`

A row can therefore only exist when both sides name the same customer and the same
tenant, and a cross-customer link fails at the database rather than in a service
check. The API repeats the rule in the link query so a mismatch reads as "not
found" instead of leaking whether the id exists elsewhere.

**Alternative rejected: `sites.project_id` (a site belongs to one project).**
Rejected because it makes the first project to claim a building its owner, which
breaks as soon as two rollouts cover the same site, and because 04-DATA_MODEL.md
§2 and invariant 3 describe the many-to-many shape. It would also require a
backfill of every existing site row to invent a project.

**Alternative rejected: enforcement in the service only.** Rejected for the same
reason the customer/site slice rejected it: a service check is one forgotten code
path away from a cross-customer record, while the composite key cannot be bypassed.

**Cost to change.** Low while the data is small: dropping `project_sites` and
adding `sites.project_id` is one migration plus a backfill. No audit event shape
depends on the choice.

**Known gap, accepted.** There is no unlink in this slice: no role holds DELETE
(D-15a), so removing a project-site association is not possible yet. If unlinking
is wanted, it should be an archive-style column (`unlinked_at`) rather than a
DELETE grant.

---

## ADR-P2-002 — Locations are one self-referencing tree per site (D-05)

**Context.** 04-DATA_MODEL.md §2 and invariant 4 require a hierarchy that is
acyclic and tenant/site consistent; D-05 asks which levels exist and how cycles are
prevented.

**Decision.**

- One table, `locations`, with `parent_id` referencing `locations` through
  `(parent_id, site_id, tenant_id)` → `(id, site_id, tenant_id)`. A parent is
  therefore always in the same site and the same tenant, by construction.
- `kind` is descriptive only, constrained to `building`, `floor`, `room`, `rack`,
  `area`, `other`. The tree carries the meaning, so a site that models a campus as
  building → floor → room and another that models it as area → rack can both work.
- Cycles are refused by a `before insert or update` trigger that walks the proposed
  parent's ancestors inside the same site and raises on a repeat. The same walk caps
  the tree at eight levels below the root, so a path query stays cheap.
- The API maps a cycle or depth refusal to `422 LOCATION_HIERARCHY_INVALID` and a
  parent from another site to `422 LOCATION_PARENT_INVALID`.

**Alternative rejected: `ltree` materialized paths.** Faster subtree reads and
cheap ancestor queries, but it needs an extension enabled on the project, and every
move has to rewrite the path of the whole subtree, which is a second source of
truth to keep consistent with `parent_id`. The trigger walk is enough at the sizes
a pilot tenant will have, and it can be replaced by `ltree` later without changing
the API shape.

**Alternative rejected: a fixed four-level enum (building/floor/room/rack).**
Rejected because it forbids the shapes the product actually meets: outdoor areas,
cabinets inside racks, and sites that stop at floor level.

**Cost to change.** Low for the kind list (a check constraint plus a contract type).
Moderate for the cycle mechanism: replacing the trigger with `ltree` needs a
backfill and a migration that keeps `parent_id` as the writable field.

**Known gap, accepted.** No move UI in this slice, though `PUT /locations/:id`
accepts a new `parentId` and the trigger protects it.

---

## ADR-P2-003 — Projects and locations use the customer/site permission matrix (D-03 remainder)

**Context.** ADR-P0-011 approved the matrix for customers and sites and said
permissions for projects and locations "remain OPEN and must not be inferred from
this table". This slice cannot ship without a rule, and inventing a different one
for two resources of the same shape would be worse than extending the approved one.

**Decision.** Projects and locations take exactly the approved customer/site rows:
Tenant Owner and Tenant Admin do everything, IT Manager and Engineer create and
update, Technician, Viewer and Auditor read, and no role deletes. The matrix lives
in `apps/api/src/auth/permissions.ts`, an allowlist per action, so an unlisted role
gets nothing.

**Alternative rejected: a narrower rule (for example Engineer reads projects but
may not create them).** Rejected because nothing in the product documentation
distinguishes the two, and an unrecorded difference would surface as a bug rather
than as a decision.

**Alternative rejected: leaving the resources out of the matrix until D-03 is
settled.** Rejected because the endpoints would then be either open or broken.

**Cost to change.** Very low: one table in one module, plus its spec.

---

## Verification

- `tests/db/migrations.test.mjs`: tenant isolation for all three tables, a
  cross-customer project link refused, a parent from another site refused, a cycle
  refused, the depth cap enforced, and no DELETE grant on any new table.
- `apps/api/src/modules/structure/application/*.spec.ts`: permission denial before
  any database work, the audit event written through the mutation's own client, and
  a failed audit rolling the mutation back.
- `apps/api/src/auth/permissions.spec.ts`: the new resources follow the matrix.
