# MVP Implementation Readiness

**Product:** TechMap by Compu Mob
**Scope:** Classification of every finding from `Documentation/Review/DOCUMENTATION_CONSISTENCY_AUDIT.md` (F-01…F-34) into READY / NEEDS CLARIFICATION / MISSING / CONFLICT, with impact and proposed resolution.
**Sources:** All 16 documentation files; audit findings; `Documentation/Review/OPEN_DECISIONS_REGISTER.md`.
**Date:** 21 December 2026

---

## 1. Verdict

**The documentation is not ready for MVP implementation or architecture finalization.**

The pack is well structured and largely self-consistent in intent, but it contains contradictions, entirely missing specifications, and many under-specified points. None of the open decisions has been resolved by the product owner.

---

## 2. Classification summary

| Classification | Count |
|---|---:|
| READY (no action; confirmed consistent) | 0 findings, 10 confirmed agreements (see §4) |
| NEEDS CLARIFICATION | 17 |
| MISSING | 14 |
| CONFLICT | 3 |

Total findings classified: 34.

---

## 3. Finding classification, impact, and proposed resolution

| ID | Classification | Impact | Proposed resolution |
|---|---|---|---|
| F-01 | CONFLICT | Two requirement ID schemes (PRD-xxx-NNN vs bare IDs) make traceability unusable. | Approve a single canonical ID scheme and remap the traceability matrix. |
| F-02 | MISSING | Traceability lacks rows for many MVP requirements (AST-005…008, NET-002…007, DWG-003…006, OPS-002…004, OFF-004…007, NFR-*). | Product owner to confirm the full requirement list; expand the matrix. |
| F-03 | MISSING | No per-requirement acceptance criteria; PRD §5 defines only an acceptance standard. | Approve an acceptance-criteria template per requirement type. |
| F-04 | CONFLICT | Documents claim to be a "complete initial specification baseline" while items are OPEN and the PRD is "Draft for consolidated approval". | Confirm pack status and authority chain with the product owner. |
| F-05 | NEEDS CLARIFICATION | Authentication method is referenced as "approved" but never selected. | Product owner to select the auth provider (D-02). |
| F-06 | NEEDS CLARIFICATION | Multi-tenant membership is conditional and unresolved. | Decide single vs multi-tenant (D-01). |
| F-07 | MISSING | Role labels listed as "proposed"; permission matrix absent. | Approve the role-permission matrix (D-03). |
| F-08 | NEEDS CLARIFICATION | Asset tag numbering/scope/concurrency and deleted-tag reuse open. | Decide (D-04). |
| F-09 | NEEDS CLARIFICATION | Location hierarchy "where required" is ambiguous; exact levels open. | Decide (D-05). |
| F-10 | MISSING | Project–site same-customer constraint has no constraint design. | Approve relationship rules and constraint design (D-20). |
| F-11 | NEEDS CLARIFICATION | IPv6 normalization and IP temporal history open. | Decide (D-06, D-07). |
| F-12 | NEEDS CLARIFICATION | Connection endpoint model open. | Decide (D-08). |
| F-13 | CONFLICT | MVP declares basic reports/export, but report templates and formats are OPEN. | Product owner decision (D-13). |
| F-14 | NEEDS CLARIFICATION | Offline workflow scope and dataset rules open. | Decide (D-18, D-12). |
| F-15 | MISSING | Account recovery, MFA, session lifetime, and device/session management are required but unspecified. | Decide (D-02). |
| F-16 | MISSING | Extensible technical attributes schema undefined. | Decide (D-17). |
| F-17 | MISSING | Drawing upload limits and allowed formats undefined. | Decide (D-10). |
| F-18 | NEEDS CLARIFICATION | Work-order states, assignment, and closeout rules open. | Decide (D-11). |
| F-19 | NEEDS CLARIFICATION | `comments` / `activity_events` conditional, undecided. | Decide (D-16). |
| F-20 | MISSING | No endpoint-level API definitions, pagination parameters, error-code enumeration, or version policy. | Approve transport/DTO selection and contract details (D-22, D-21). |
| F-21 | NEEDS CLARIFICATION | API path nesting is inconsistent for interfaces/IP addresses. | Decide route semantics (D-22). |
| F-22 | NEEDS CLARIFICATION | Required UI states "as applicable" is undefined per screen. | Define state applicability per screen. |
| F-23 | NEEDS CLARIFICATION | First-tenant setup journey requires a tenant creation flow, but tenant lifecycle policy is OPEN. | Decide tenant lifecycle (D-15). |
| F-24 | MISSING | Physical constraints, soft-delete policy, idempotency ledger schema, sync schema, and audit enforcement mechanism unspecified. | Decide the open schema decisions in 04-DATA_MODEL.md §4 and constraint design. |
| F-25 | NEEDS CLARIFICATION | Connection endpoint semantics ambiguous. | Resolve together with D-08. |
| F-26 | MISSING | Search contract undefined. | Decide (D-21). |
| F-27 | MISSING | Performance workload/SLOs undefined (NFR-PERF-001). | Define measured workload and agreed SLOs. |
| F-28 | MISSING | No test IDs/registry; traceability incomplete. | Approve a test registry and expand traceability (D-23, D-24). |
| F-29 | NEEDS CLARIFICATION | Technology baseline unverifiable (no repository present). | Resolve the stack decision (03-ARCHITECTURE.md §3). |
| F-30 | NEEDS CLARIFICATION | Terminology drift (e.g., "IP address" vs "IP assignment"). | Approve a canonical glossary (D-25). |
| F-31 | MISSING | Audit scope for authentication/session events undefined. | Decide (D-26). |
| F-32 | NEEDS CLARIFICATION | Archive/cancel/restore semantics open. | Decide soft-delete/archive policy (D-09). |
| F-33 | NEEDS CLARIFICATION | Conflict resolution rules under-specified (merge rules, thresholds, workflow). | Decide (D-27). |
| F-34 | MISSING | Numeric business targets OPEN (conversion, retention, latency SLOs, pricing). | Commercial decisions required. |

---

## 4. READY items (confirmed consistent, no action required)

The following points are consistently supported across documents and were verified without conflict:

- Tenant isolation is a foundational security property, not a UI filter (01-PRODUCT_CHARTER.md §6; ADR-0003; 03-ARCHITECTURE.md §4; 05-SECURITY_RBAC.md §3).
- Documented, Observed, and Simulated information are never silently conflated (02-PRD.md §3; ADR-0006; 08-UX_PRODUCT_FLOWS.md §1).
- An IP address is not proof of reachability/online status (02-PRD.md PRD-AST-008; 04-DATA_MODEL.md invariant 6).
- Diagrams reference canonical domain records rather than duplicating them (ADR-0005; 02-PRD.md PRD-DWG-004).
- Discovery candidates are not accepted assets until human review (02-PRD.md §3; ADR-0011).
- Zabbix and future monitoring are read-only (01-PRODUCT_CHARTER.md §7 future; ADR-0012).
- Idempotency/outbox requirements are consistent across PRD-OFF-004, 07-OFFLINE_SYNC.md §3/§4, and 06-API_CONTRACT.md §3.
- Conflict handling forbids silent overwrite (02-PRD.md PRD-OFF-006; 07-OFFLINE_SYNC.md §5).
- Migration discipline: migrations immutable once applied (04-DATA_MODEL.md §5; 11-OPERATIONS_RELEASE.md §2).
- Audit records must not be editable by ordinary tenant roles (05-SECURITY_RBAC.md §6; 04-DATA_MODEL.md invariant 9).
- MVP/future separation is maintained (01-PRODUCT_CHARTER.md §7; 10-DELIVERY_ROADMAP.md).

---

## 5. Domain readiness assessment

| Domain | Overall classification | Key gaps | Impact | Proposed resolution |
|---|---|---|---|---|
| Identity & Tenancy | NEEDS CLARIFICATION / MISSING | F-05, F-06, F-15, F-31 (ambiguous/missing); F-07, F-24, F-28 (missing) | Auth method, membership model, permission matrix, auth audit scope, constraint design, test traceability undecided | Product owner decisions (D-01, D-02, D-03, D-26) plus test registry (D-23/D-24) |
| Organization Structure | NEEDS CLARIFICATION / MISSING | F-09, F-19 (ambiguous); F-10, F-24 (missing) | Hierarchy levels, project–site constraint design, physical constraints | Decisions D-05, D-20, open schema decisions in 04-DATA_MODEL.md §4 |
| Asset Registry | NEEDS CLARIFICATION / MISSING | F-08, F-11 (ambiguous); F-16, F-24 (missing) | Tag rules, IP schema, attributes, constraint design | Decisions D-04, D-06/D-07, D-17 |
| Network Documentation | NEEDS CLARIFICATION | F-12, F-25 (ambiguous) | Endpoint model and endpoint semantics | Decision D-08 |
| Drawings & Visualization | MISSING | F-17 | Upload limits/formats, editor library | Decision D-10 |
| Operations | NEEDS CLARIFICATION | F-18, F-32 | Work-order lifecycle, archive policy | Decisions D-11, D-09 |
| Offline PWA & Sync | NEEDS CLARIFICATION | F-14, F-33 | Offline workflow scope, conflict rules, dataset retention | Decisions D-18, D-27, D-12 |
| Reports & Exports | CONFLICT | F-13 | MVP includes basic reports but templates/formats are OPEN | Decision D-13 |
| Security & RBAC | MISSING | F-07, F-15, F-24 | Permission matrix, auth hardening, constraint design | Decisions D-03, D-02; schema decisions |
| API Contract | MISSING | F-20, F-26, F-28 | Endpoint, pagination, error, version, search contracts | Decisions D-22, D-21; contract registry |
| Data Model & Persistence | MISSING | F-24 | Constraint design, soft-delete policy, idempotency/sync schema | Open schema decisions in 04-DATA_MODEL.md §4 |
| Tests & Evidence | MISSING | F-02, F-03, F-28 | Acceptance criteria, traceability, test IDs | Decisions D-23, D-24; test registry |
| Architecture & Technology | NEEDS CLARIFICATION | F-29 | Technology baseline unverifiable | Stack decision (03-ARCHITECTURE.md §3) |

No domain is READY.

---

## 6. Critical blockers (summary)

1. Authentication provider, MFA, session lifetime, account recovery (D-02) — blocks Phase 1.
2. Membership model (D-01) — blocks Phase 1 and offline account/tenant switching (Phase 6).
3. Role-permission matrix (D-03) — blocks Phase 1 authorization.
4. Asset tag numbering/scope/concurrency (D-04) — blocks Phase 3.
5. Location hierarchy and supported types (D-05) — blocks Phase 2.
6. IP/VLAN schema, IPv6 normalization, IP temporal history (D-06/D-07) — blocks Phases 3–4.
7. Connection endpoint model (D-08) — blocks Phase 4.
8. Soft-delete/archive policy (D-09) — affects Phases 2–5.
9. Diagram editor library and file formats/size limits (D-10) — blocks Phase 5.
10. Work-order states/assignment/closeout (D-11) — blocks Phase 5.
11. Offline dataset preparation/retention (D-12) — blocks Phase 6.
12. Report templates and export formats (D-13) — blocks Phase 5/7 reports.
13. Hosting region, backup RPO/RTO, production SLOs (D-14) — blocks Phase 7 and environment choice for all phases.
14. Pricing, subscription/billing, quotas, tenant lifecycle (D-15) — blocks first-tenant setup journey (Phase 2) and commercial scope.
15. Extensible technical attributes schema (D-17), comments/activity_events (D-16), offline workflow scope (D-18), project–site relationship rules (D-20), search contract (D-21), API transport/DTO/versioning policy (D-22), acceptance-criteria template (D-23), requirement ID scheme (D-24), terminology glossary (D-25), auth audit scope (D-26), conflict resolution rules (D-27), performance workload/SLOs (from F-27) — cross-cutting gaps.

Full list: `Documentation/Review/OPEN_DECISIONS_REGISTER.md`.

---

## 7. Recommended next stage

**Phase 0 completion — product-owner decision round.**

Concretely:

1. Product owner reviews and approves the open decisions listed in `Documentation/Review/OPEN_DECISIONS_REGISTER.md`, starting with the Phase 1 blockers (D-01…D-03, D-02) since identity, tenancy, RBAC, and audit cannot be designed without them.
2. Re-run this readiness assessment after decisions are recorded; any finding that remains unresolved blocks the affected phase.
3. Only then begin implementation using the vertical-slice method of `13-AGENT_PLAYBOOK.md` (database/domain → server contract → authorization → UI → E2E → evidence), starting with the Foundation phase (Phase 1) per `10-DELIVERY_ROADMAP.md`.

No implementation has been started.
