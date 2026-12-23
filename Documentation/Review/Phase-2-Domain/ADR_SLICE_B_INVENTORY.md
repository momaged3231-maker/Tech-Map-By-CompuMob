# ADR: Phase 2 slice B, assets, interfaces and addresses

**Status:** Taken by the build on 2026-12-23, pending product-owner review. Each
decision is revisitable and names what changing it would cost.
**Scope:** D-04 (asset tags), D-06 (address storage), D-07 (assignment history),
the three states principle from ADR-0006, and the D-03 remainder for assets,
interfaces and addresses.

---

## ADR-P2-004 — Asset tags come from one database sequence (D-04)

**Decision.** `assets.asset_tag` has a column default of
`'TM-' || lpad(nextval('asset_tag_seq')::text, 6, '0')`, a unique constraint, a
format check, and a trigger that refuses any later change. The API never accepts a
tag from the client and never computes one; the database allocates it inside the
insert.

**Alternative rejected: per-tenant counters.** A counter table per tenant with a
row lock gives tenant-scoped numbering, which reads better in a report, but it adds
a locking table, a second write per asset, and a failure mode where a rolled-back
insert leaves a gap. A single sequence already guarantees uniqueness, which is the
property the product needs, and a gap in the numbering is not a defect.

**Alternative rejected: a client-supplied tag.** Any caller can then invent a tag,
collide with an existing one, or fix a typo by editing history. Both are refused by
the immutability trigger.

**Consequence accepted.** Tags are globally sequential, so a tag hints at how many
assets exist across all tenants. Tags are never reused, which is what makes an old
label on a device in a rack still mean something.

**Cost to change.** Low while data is small: a new sequence and a backfill of
`asset_tag` is one migration. Any change after tags are printed on labels is not.

---

## ADR-P2-005 — Addresses are stored as `inet`, and an interface holds many (D-06)

**Decision.** `interface_addresses.address` is a Postgres `inet`, unique per
interface. The API returns `host(address)` and `family(address)`, so the client
gets a normalized string and a 4 or 6 without parsing it. IPv4 and IPv6 are the
same column and the same code path.

**Alternative rejected: a text column with a regex.** Postgres would then accept
whatever the regex missed, and every consumer would re-implement family detection.
`inet` refuses an invalid address at the boundary, and the API turns that refusal
(`22P02`) into `422 ADDRESS_INVALID` instead of a 500.

**Alternative rejected: separate columns for family and address.** Two columns that
can disagree, for information the type already knows.

**Note on scope.** Uniqueness is per interface, not per tenant, so the same address
on two interfaces is allowed. That is deliberate: virtual IPs and anycast exist, and
blocking them would need an exception mechanism on day one. Flagging duplicates is
a report, not a constraint.

---

## ADR-P2-006 — Address assignments are current state, not history (D-07)

**Decision.** One row per current assignment. Editing an address rewrites the row
and the audit event records what changed. There is no `effective_from` or
`effective_to` in this slice.

**Alternative rejected: temporal history from MVP.** Correct for an inventory that
answers "what did this port have in March", but it doubles the write path, every
read has to filter by time, and nothing in the current screens asks the question.
The audit trail already records who changed what, which covers the immediate need.

**Cost to change.** Moderate and additive: a history table fed by a trigger can be
added later without changing the API shape.

---

## ADR-P2-007 — The three states are in the schema, not in a convention (ADR-0006)

**Decision.** `assets`, `network_interfaces` and `interface_addresses` each carry
`provenance`, constrained to `documented`, `observed` or `simulated`, defaulting to
`documented`. A trigger refuses a row whose provenance is not `documented` when the
effective role is `authenticated`, so a tenant request can only record what a person
typed. A collector or an importer connects as a privileged role and may write
`observed`; a simulation writes `simulated`. The API does not accept `provenance`
from the client at all.

There is also no reachability column anywhere in this slice. `status` is a lifecycle
state (`planned`, `active`, `maintenance`, `retired`), not a liveness one, and an
address is documentation that an interface is configured with it. Nothing becomes
online because it has an IP.

**Alternative rejected: a single `source` text column.** Free text cannot be
constrained, so "observed" and "documentation from a site survey" end up in the same
column and the distinction ADR-0006 requires is lost.

**Alternative rejected: `is_online` on the asset.** It would be a monitoring claim
that this slice cannot support, and ADR-0006 says simulation is not monitoring.
Reachability belongs to a later monitoring integration, with its own provenance.

**Cost to change.** Low for the value list. Removing the guard would be a policy
regression, not a refactor.

---

## ADR-P2-008 — Assets, interfaces and addresses use the customer/site matrix (D-03 remainder)

**Decision.** The three new resources take the ADR-P0-011 rows unchanged: Tenant
Owner and Tenant Admin do everything, IT Manager and Engineer create and update,
Technician, Viewer and Auditor read, no role deletes. Manufacturers and device
models are governed by the `asset` rows, since they are reference data for assets.

**Alternative rejected:** a separate rule for reference data, or leaving the
resources out of the matrix. Neither is supported by the documentation, and the
second would ship open or unusable endpoints.

**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-013.

---

## Verification

- `tests/db/migrations.test.mjs`: tenant isolation on assets, interfaces and
  addresses; a generated, unique and immutable tag; the provenance guard refusing
  an observed row from a tenant role while a privileged connection may write one;
  one interface holding a v4 and a v6 address; duplicate and invalid addresses
  refused; no DELETE grant on any new table.
- `apps/api/src/modules/inventory/application/*.spec.ts`: permission denial before
  any database work, the tag never leaving the service, audit on the mutation's own
  client, and the 404/409/422 mapping for a missing site, a taken name and a bad
  address.
- `infrastructure/supabase/scripts/verify.mjs`: now checks every table including
  these five, and fails on a destructive grant.
