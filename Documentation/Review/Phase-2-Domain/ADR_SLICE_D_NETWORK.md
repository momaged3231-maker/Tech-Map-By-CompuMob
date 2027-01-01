# ADR: Phase 2 slice D, networks, segments, VLANs and connections

**Status:** Taken by the build on 2026-12-23, pending product-owner review. Each
decision is revisitable.
**Scope:** PRD-NET-001 to 007, D-08 (connection endpoints), the VLAN part of D-06,
and the D-03 remainder for networks, VLANs and connections.

---

## ADR-P2-013 — A connection is a row with endpoint rows, not two columns (D-08)

**Decision.**

- `connections` holds what the link is: kind (`physical` or `logical`), label,
  notes, provenance.
- `connection_endpoints` holds the ends: a position from 1 to 16, and exactly one
  of `interface_id` or `asset_id`. Positions are unique per connection, and the
  same end cannot appear twice in one connection.
- The API creates a connection and its two ends in one transaction, so a
  connection can never exist with fewer than two ends. There is no delete path, so
  ends cannot disappear afterwards; more ends can be added later, which is what a
  patch panel, a wall outlet with two runs, or a wireless link needs.
- Both ends are enforced by composite foreign keys carrying the tenant, so a
  connection cannot reference another tenant's interface or asset.

**Alternative rejected: `from_interface_id` and `to_interface_id` columns.** The
obvious shape, and it cannot express a patch panel or a shared medium: there is no
third end, and "from" and "to" imply a direction a cable does not have. It also
makes adding a fourth end a migration.

**Alternative rejected: a JSON array of endpoints on the connection.** No foreign
keys, so an endpoint can point at a deleted or another tenant's record, and no
query can answer "what is plugged into this port".

**Alternative rejected: endpoint rows without a position.** Order then depends on
insert time, and a two-ended cable and a five-ended panel become the same thing in
the UI.

**Cost to change.** Low: the endpoint table is the general case, so narrowing to two
columns later is a migration with a backfill, and widening never needs one.

---

## ADR-P2-014 — Networks, segments and VLANs (PRD-NET-001, 003; D-06 remainder)

**Decision.**

- A `network` is a documented network, optionally scoped to one site. Tenant-wide
  is allowed because a WAN or a VPN is real and is not a property of one site.
- A `network_segment` is a subnet of a network: `cidr` is a Postgres `cidr`, so the
  value is validated and carries its own family. The gateway is an `inet` and two
  check constraints require it to be inside the subnet and of the same family.
- A `vlan` belongs to a site with a number from 1 to 4094, unique per site. A
  segment may reference a VLAN; the API refuses a VLAN from another site when the
  network is site-scoped, which the database cannot express because a network's site
  is optional.
- Membership is `segment_members`: exactly one of interface or asset per row,
  unique per segment, so "which segment is this port in" is a query.

**Amendment, 2 January 2027: the membership UI is hidden.** The rows stay, and the API
still accepts a membership, but the screens no longer offer one: the "Asset in a subnet"
mode is gone from the site page's network card, and the subnet list no longer opens a
member list. The reason is the open question in "What is still missing" below - whether an
address on a port is proof that the device is in that subnet. While that is undecided the
member list is a second copy of what the addresses say, maintained by hand, which is the
duplication the information-architecture review was about. If the answer is yes,
membership becomes derived and the existing rows are backfilled from addresses; if it is
no, the control returns as something a person maintains. No table, row or grant changed.

**Alternative rejected: VLAN as an integer on the segment.** Then two segments can
claim VLAN 10 with different names, and there is no place to document the VLAN
itself (name, description, site).

**Alternative rejected: segments as free text on the network.** PRD-NET-001 says
document networks and network segments; a text field cannot be validated, joined or
queried by address.

---

## ADR-P2-015 — Documented versus observed connectivity (PRD-NET-006, 007)

**Decision.** Every slice D table carries `provenance`, and the slice B guard
refuses anything but `documented` from a tenant request. A collector writing
`observed` links later needs a privileged connection, exactly as with the asset
tables. Nothing in this slice sends configuration to any device, which is PRD-NET-007
by construction: there is no code path that talks to equipment.

**Alternative rejected: a single `is_observed` boolean.** Two states cannot express
`simulated`, and ADR-0006 requires all three.

---

## ADR-P2-016 — Network, VLAN and connection permissions (D-03 remainder)

**Decision.** The three resources take the ADR-P0-011 rows unchanged. Segments and
segment membership are governed by `network`.
**Record:** `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-015.

---

## What is still missing before a first real deploy

The honest list, for the product owner to decide what ships and what waits.

**Blocks a confident deploy**

1. **Membership administration** (PRD-RBAC-003). Roles are enforced everywhere but
   can only be assigned in SQL. Without it, onboarding a second person needs a
   database client.
2. **Archive and restore** (D-09). Nothing can be archived or removed, by design, so
   a retired asset or a wrong record stays in every list forever. This is now a
   usability problem, not a purity question.
3. **Storage limits and the orphan sweep.** The live bucket's size and MIME limits
   were not readable from here; the API enforces 25 MiB and the allowlist, and the
   bucket must be at least as permissive. An upload that stores the object and then
   fails to commit leaves an object with no row and nothing can delete it yet.

**Needed for a real v1, can follow a limited pilot**

4. **Offline PWA and the outbox** (PRD-OFF-001 to 007): no local store, no
   idempotency ledger, no sync status. The API is idempotent nowhere.
5. **Work orders and maintenance records** (PRD-OPS-001, 002): no tables; the state
   machine is an open decision.
6. **Reports and exports** (PRD-RPT-001, 002): formats are OPEN in the PRD.
7. **Asset search and pagination** (PRD-AST-001): every list endpoint returns the
   whole table. Fine for a pilot site, not for a customer with thousands of assets.
8. **Asset category and extensible attributes** (PRD-AST-005): manufacturer, model,
   serial and notes exist; category and custom attributes do not.
9. **Ordinary-user MFA policy** (ADR-P0-002 remainder): privileged roles require
   `aal2`; whether a technician must enrol is undecided.

**Operational gaps**

10. No end-to-end test against a real Postgres: the migration suite runs in PGlite,
    which proves policies and constraints but not the pooler, Supabase auth or
    storage.
11. No backup or restore drill, no rate limiting (the upload endpoint is the obvious
    target), and observability is request ids only.
12. Tenant switching in the UI is the default membership only; the API accepts a
    tenant header the screens never send.

## Verification

- `tests/db/migrations.test.mjs`: tenant isolation on all six tables; VLAN range and
  per-site uniqueness; a gateway outside the subnet or of the wrong family refused;
  a duplicate subnet refused; a segment member with no target, two targets or a
  duplicate refused; a connection endpoint with no target refused, positions unique,
  a duplicate end refused; an observed row refused from a tenant role; no DELETE
  grant on any new table.
- `apps/api/src/modules/network/application/network.service.spec.ts`: permission
  denial before any database work, the 400/404/409/422 mapping, and a connection
  created with both ends and audited once.
- `apps/api/src/auth/permissions.spec.ts`: the three new resources follow the matrix.
- `infrastructure/supabase/scripts/verify.mjs`: covers all twenty-five tables.
