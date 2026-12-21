# Documentation Consistency Audit

**Product:** TechMap by Compu Mob
**Scope:** All 16 files in `Documentation/` (00-README through 15-GLOSSARY)
**Author role:** Principal Software Architect, Product Engineer, Technical Lead
**Date:** 21 December 2026
**Method:** Full read of every source document; cross-document comparison. No source document was modified.

---

## 1. Audit method

1. Extracted every requirement ID, decision ID, and explicit OPEN marker from all documents.
2. Compared requirement IDs across the PRD, the traceability matrix, and the ADR open decisions.
3. Checked cross-references (PRD → charter → architecture → data model → security → API → offline → UX → tests → roadmap → operations).
4. Classified each finding as CONTRADICTION, MISSING SPEC, AMBIGUOUS, or GAP (dependency that blocks implementation).
5. Contradictions were **not** resolved silently; each one is flagged as requiring a product-owner decision.

---

## 2. Summary counts

| Classification | Count |
|---|---:|
| CONTRADICTION | 3 |
| MISSING SPEC | 14 |
| AMBIGUOUS | 15 |
| GAP (blocking dependency) | 2 |

Total findings: 34 (some findings combine several gaps; each is listed once with all sources).

---

## 3. Findings

Legend for Type: **CONTRADICTION** = documents assert opposite things; **MISSING SPEC** = a required behavior is never specified; **AMBIGUOUS** = more than one reading is possible; **GAP** = an unresolved dependency that blocks a phase.

| ID | Area | Finding | Type | Sources | Impact | Resolution requirement |
|---|---|---|---|---|---|---|
| F-01 | Requirements | Requirement ID schemes are inconsistent: the PRD uses `PRD-<AREA>-<NNN>` (e.g., PRD-AST-001), the traceability matrix uses bare IDs (AUTH-001, AST-001, DISC-001), and NFR IDs (`NFR-SEC-001`) appear in neither. Traceability labels also do not line up with PRD IDs (e.g., "ORG-002 \| Project belongs to one customer" corresponds to PRD-ORG-003; "ORG-003 \| Project may associate to multiple same-customer sites" corresponds to PRD-ORG-004). | CONTRADICTION | 02-PRD.md §2, §4; 14-REQUIREMENTS_TRACEABILITY.md rows | Traceability cannot be used to verify requirement coverage. | Product owner must approve a single canonical ID scheme. |
| F-02 | Traceability | Traceability matrix is incomplete: it has no rows for PRD-AST-005 (asset fields), AST-006 (multiple IPs), AST-007 (lifecycle/provenance), AST-008 (no online inference), PRD-NET-002…007, PRD-DWG-003…006, PRD-OPS-002…004, PRD-OFF-004…007, and all NFR IDs. | MISSING SPEC | 02-PRD.md §2 (all requirement bullets); 14-REQUIREMENTS_TRACEABILITY.md | Missing evidence linkage for many MVP requirements. | Product owner to confirm the full requirement list and ID mapping. |
| F-03 | Acceptance | No per-requirement acceptance criteria exist. PRD §5 defines an "Acceptance standard" only, and the traceability matrix closes by saying each requirement must be expanded into detailed acceptance criteria. | MISSING SPEC | 02-PRD.md §5; 14-REQUIREMENTS_TRACEABILITY.md closing note | Acceptance cannot be written or verified per requirement. | Product owner to approve an acceptance-criteria template per requirement ID. |
| F-04 | Governance | Documents claim to be a "complete initial specification baseline" (00-README.md "Status: Foundational baseline", "This is a complete initial specification baseline") while also marking many items OPEN and calling the PRD "Status: Draft for consolidated approval". Self-description conflicts with the OPEN markers. | CONTRADICTION | 00-README.md; 02-PRD.md header | Undermines governance: documents look final when they are not yet approved. | Product owner to confirm the pack status and the authority chain. |
| F-05 | Security/Auth | Authentication method is never selected: PRD-AUTH-001 says "Users can authenticate using the approved authentication method", but the ADR open decisions list "Authentication provider, MFA, session duration, and account recovery" as OPEN. | AMBIGUOUS | 02-PRD.md PRD-AUTH-001; 12-ADR_REGISTER.md OPEN DECISIONS | Auth provider choice affects hosting and every phase. | Product owner decision required. |
| F-06 | Tenancy | Membership model is unresolved: PRD-TEN-002 makes multi-tenant membership conditional on "the approved membership model", and the ADR lists "Multi-tenant membership: single-tenant user vs multi-tenant user in first release" OPEN. Offline account/tenant switching tests are required (07-OFFLINE_SYNC.md §9) but behavior depends on this decision. | AMBIGUOUS | 02-PRD.md PRD-TEN-002; 12-ADR_REGISTER.md OPEN DECISIONS; 07-OFFLINE_SYNC.md §9 | Blocks tenant isolation test design and offline account/tenant switching. | Product owner decision required. |
| F-07 | Security/RBAC | The RBAC baseline lists proposed roles (Tenant Owner, Tenant Admin, IT Manager, Engineer, Technician, Viewer/Auditor) but "final permissions must be approved in a permission matrix"; the ADR lists "Exact role-permission matrix and custom roles" OPEN. Role labels are not behavior. | MISSING SPEC | 05-SECURITY_RBAC.md §4; 12-ADR_REGISTER.md OPEN DECISIONS | Cannot derive authorization from role names. | Product owner to approve the permission matrix. |
| F-08 | Assets | Asset tag rules are open: PRD-AST-003 says the format uses the `TM-` prefix but "exact numbering/tenant scope and concurrency strategy are OPEN"; 04-DATA_MODEL.md §4 repeats the open scope, sequence allocation, and deleted-tag reuse policy; the traceability row "AST-002 \| TM-prefixed asset tag" presumes allocation and uniqueness tests. | AMBIGUOUS | 02-PRD.md PRD-AST-003; 04-DATA_MODEL.md §4; 14-REQUIREMENTS_TRACEABILITY.md row AST-002 | Tag uniqueness/scope and concurrency cannot be designed or tested. | Product owner decision required. |
| F-09 | Organization | Location hierarchy is underspecified: PRD-LOC-001 says sites "support a structured location hierarchy where required (for example buildings, floors, rooms, racks/areas)" — the "where required" obligation is ambiguous; PRD-LOC-002 requires cycle/invalid parent-child prevention; 04-DATA_MODEL.md invariant 4 requires acyclicity; the ADR lists "Exact site/location hierarchy and supported location types" OPEN. | AMBIGUOUS | 02-PRD.md PRD-LOC-001, PRD-LOC-002; 04-DATA_MODEL.md §2, §3; 12-ADR_REGISTER.md OPEN DECISIONS | Hierarchy depth, allowed levels, and enforcement mechanism are unknown. | Product owner decision required. |
| F-10 | Organization/Data | The project–site same-customer constraint is stated narratively ("Project N—M sites through `project_sites`, constrained so both belong to the same customer") but no constraint definition (columns, composite unique/FK) exists; PRD-ORG-002 says relationships are "subject to the approved relationship rules". | MISSING SPEC | 02-PRD.md PRD-ORG-002, PRD-ORG-004; 04-DATA_MODEL.md §2 | Cannot verify the invariant in database tests. | Product owner to approve relationship rules and constraint design. |
| F-11 | Assets/IP | IP schema details are open: PRD-AST-006 requires IPs not be modeled as a scalar on the asset and that an asset may have multiple IPv4/IPv6 addresses; 04-DATA_MODEL.md defines `ip_addresses` with family/version and normalized value; the ADR lists "Network/IP/VLAN schema details and IPv6 normalization rules" and "Whether IP address assignments require temporal history from MVP" OPEN. | AMBIGUOUS | 02-PRD.md PRD-AST-006; 04-DATA_MODEL.md §1, §2; 12-ADR_REGISTER.md OPEN DECISIONS | IP-to-interface/endpoint assignment rules and normalization cannot be designed. | Product owner decision required. |
| F-12 | Network | Connection endpoint model is open: PRD-NET-005 requires endpoints to be validated and not to silently point to deleted/unauthorized records; 04-DATA_MODEL.md defines `connection_endpoints` ("endpoint representation where a connection has two or more ends") and states "Asset/interface endpoints participate in physical/logical connections"; the ADR lists "Detailed connection endpoint model for patch panels, wall outlets, switch ports, and wireless links" OPEN. | AMBIGUOUS | 02-PRD.md PRD-NET-005; 04-DATA_MODEL.md §1, §2; 12-ADR_REGISTER.md OPEN DECISIONS | Endpoint cardinality, directionality, and validation rules are unknown. | Product owner decision required. |
| F-13 | Reports | Report scope conflicts: PRD-RPT-001 says authorized users can produce summaries and export supported reports; PRD-RPT-002 says "Exact report templates and formats are OPEN and must be finalized before implementation"; 01-PRODUCT_CHARTER.md §7 MVP says "Basic reports/export where defined in the PRD". | CONTRADICTION | 02-PRD.md PRD-RPT-001, PRD-RPT-002; 01-PRODUCT_CHARTER.md §7 | MVP is declared to include basic reports, but their content cannot be determined. | Product owner decision required. |
| F-14 | Offline | Offline workflow scope is open: PRD-OFF-002 says "Approved workflows can be performed offline"; UX Journey E says "prepare approved offline dataset"; 07-OFFLINE_SYNC.md §2 says only "explicitly approved data" may be cached; the ADR lists "Offline dataset preparation and retention policy on shared devices" OPEN. | AMBIGUOUS | 02-PRD.md PRD-OFF-002; 08-UX_PRODUCT_FLOWS.md Journey E; 07-OFFLINE_SYNC.md §2; 12-ADR_REGISTER.md OPEN DECISIONS | Which records can be created/updated offline, and how offline data is prepared/retained, cannot be determined. | Product owner decision required. |
| F-15 | Security | Account recovery, MFA policy, session lifetime, and device/session management are required to be "defined before production" (05-SECURITY_RBAC.md §2) but none are specified anywhere; the ADR lists them OPEN. | MISSING SPEC | 05-SECURITY_RBAC.md §2; 12-ADR_REGISTER.md OPEN DECISIONS | Session handling and credential policy cannot be designed. | Product owner decision required. |
| F-16 | Assets | "Extensible technical attributes" (PRD-AST-005) has no schema definition (attribute key/value? typed? constrained per asset type?). | MISSING SPEC | 02-PRD.md PRD-AST-005; 04-DATA_MODEL.md §1 | Attribute capture cannot be implemented. | Product owner decision required. |
| F-17 | Drawings | Drawing upload limits and allowed formats are never defined: PRD-DWG-001 says uploads are allowed "within configured limits and allowed formats". | MISSING SPEC | 02-PRD.md PRD-DWG-001 | Upload validation and storage sizing cannot be designed. | Product owner decision required (also listed in ADR open decisions as "diagram editor library and supported file formats/size limits"). |
| F-18 | Operations | Work-order scope, states, assignment model, and closeout rules are open: PRD-OPS-002 says work orders are "supported within the approved MVP scope"; 04-DATA_MODEL.md defines `work_orders` and `work_order_events`; the ADR lists "Work-order states, assignment, and closeout rules" OPEN. | AMBIGUOUS | 02-PRD.md PRD-OPS-002; 04-DATA_MODEL.md §1; 12-ADR_REGISTER.md OPEN DECISIONS | Work order lifecycle cannot be specified. | Product owner decision required. |
| F-19 | Data model | `comments` / `activity_events` are declared conditional ("only if needed beyond audit events; avoid duplicating audit semantics") with no decision whether they are modeled. | AMBIGUOUS | 04-DATA_MODEL.md §1 | Whether extra comment/activity entities are required is unknown. | Product owner decision required. |
| F-20 | API | The API contract lacks endpoint-level definitions for most resource groups (06-API_CONTRACT.md §2 lists only group names), lacks pagination parameter definitions (page size/cursor/ordering allowlist), lacks an error code enumeration (only one example, VALIDATION_ERROR), and has no version/compatibility policy (06 §1 says "versioned or have an explicit compatibility policy"). | MISSING SPEC | 06-API_CONTRACT.md §1–§5, §8 | Endpoints, pagination, errors, and versioning cannot be implemented or tested. | Product owner to approve transport and DTO selection (see also F-29). |
| F-21 | API | Resource path inconsistency: the contract exposes `/assets/{id}/interfaces` but `/interfaces/{id}/ip-addresses`, while the domain model assigns IPs to interfaces or "explicitly modeled endpoints". | AMBIGUOUS | 06-API_CONTRACT.md §2; 04-DATA_MODEL.md §1 | Route semantics for IP-address subresources are unclear. | Product owner decision required. |
| F-22 | UX | "Every data screen must define loading, empty, populated, validation error, server error, forbidden, offline, stale data, and conflict states **as applicable**" — the applicability of each state is not defined per screen. | AMBIGUOUS | 08-UX_PRODUCT_FLOWS.md §4 | Which states are mandatory for which screens cannot be determined. | Product owner decision required. |
| F-23 | UX | Journey A ("first tenant setup": create tenant → configure profile → invite members → assign roles → create customer → create project → create site → build location hierarchy) requires a tenant creation flow, but tenant lifecycle policy is OPEN (ADR) and no tenant creation requirement exists in the PRD. | GAP | 08-UX_PRODUCT_FLOWS.md Journey A; 12-ADR_REGISTER.md OPEN DECISIONS; 02-PRD.md (no tenant creation requirement) | Journey A cannot be implemented. | Product owner decision required. |
| F-24 | Data model | Physical constraints are unspecified. The invariants in 04-DATA_MODEL.md §3 (tenant ownership path, no cross-tenant FKs, project/site customer match, location acyclicity, connection endpoint validity, audit append-only, tenant ID not trusted from client) are required, but the mechanisms (which constraint types, which policies, triggers vs declarative rules) are deferred to "migration design", and open decisions leave soft-delete/archive policy, idempotency ledger schema, sync batch/operation schema, and audit append-only enforcement mechanism undefined. | MISSING SPEC | 04-DATA_MODEL.md §1, §3, §4, §5 | Database invariants cannot be designed or tested; NFR-DATA-001 ("Referential integrity is enforced by database constraints") is unimplementable as written. | Product owner decision required on each open schema decision. |
| F-25 | Network | Semantics of "Asset/interface endpoints participate in physical/logical connections" (04-DATA_MODEL.md §2) are ambiguous once the endpoint model is OPEN (F-12). | AMBIGUOUS | 04-DATA_MODEL.md §2 | Connection endpoint semantics cannot be derived. | Product owner decision required (see F-12). |
| F-26 | API | Search is mentioned only negatively ("validated search fields", 06 §5) with no search endpoint, parameter, or result contract. | MISSING SPEC | 06-API_CONTRACT.md §5 | Search behavior cannot be implemented. | Product owner decision required. |
| F-27 | NFR | NFR-PERF-001 requires performance targets to be "defined through measured workload and agreed SLOs; do not invent targets", but no workload model or SLO values exist anywhere. | MISSING SPEC | 02-PRD.md NFR-PERF-001; 01-PRODUCT_CHARTER.md §8 (numeric targets OPEN) | Performance baseline cannot be planned. | Product owner decision required. |
| F-28 | Tests | Test strategy says "Requirement IDs mapped to tests" (09 §4) and traceability says rows must link to "actual test IDs, code paths, and release evidence", but no test IDs or test registry are defined anywhere; the traceability matrix itself is incomplete (F-02). | MISSING SPEC | 09-TEST_STRATEGY.md §4; 14-REQUIREMENTS_TRACEABILITY.md | Tests cannot be traced to requirements. | Product owner to approve a test registry and traceability expansion. |
| F-29 | Architecture | The technology baseline is unverifiable: 03-ARCHITECTURE.md §3 says the previous context used Next.js and Supabase/PostgreSQL and to confirm exact versions "from the repository", but no repository exists in the workspace; 09-TEST_STRATEGY.md §3 says RLS verification is on "real PostgreSQL/Supabase". No decision on the target stack was recorded. | GAP | 03-ARCHITECTURE.md §3; 09-TEST_STRATEGY.md §3 | Stack choice (framework, DB, hosting) is blocked. | Product owner decision required. |
| F-30 | Terminology | Terminology drifts across documents: "IP address(s)" (02-PRD PRD-AST-006, PRD-NET-003) vs "IP assignment(s)" (04-DATA_MODEL.md, 15-GLOSSARY); "connection endpoints" (02-PRD PRD-NET-005) vs `connection_endpoints` (04); "location hierarchy" (02-PRD, 15-GLOSSARY) vs "hierarchy" (04 invariant 4); "asset tag" (02-PRD) vs tag uniqueness scope (04 §4). | AMBIGUOUS | 02-PRD.md; 04-DATA_MODEL.md; 15-GLOSSARY.md | Ambiguous which term is canonical. | Product owner to approve a canonical term glossary. |
| F-31 | Security/Audit | Audit scope is undefined: PRD-AUD-001 requires audit for "security-sensitive and business-critical mutations", and 05-SECURITY_RBAC.md §6 lists audit record fields, but it is not stated which authentication/session events (login, logout, token refresh, failed login) are security-sensitive or must produce audit events. | MISSING SPEC | 02-PRD.md PRD-AUD-001; 05-SECURITY_RBAC.md §6 | Audit coverage for auth events cannot be determined. | Product owner decision required. |
| F-32 | Data model | Archive/cancel/restore semantics are open: PRD-OPS-004 says important records are "archived/cancelled rather than destructively erased where auditability requires it"; 04-DATA_MODEL.md §4 lists "Soft-delete/archive policy by entity" OPEN; no restore path is specified. | AMBIGUOUS | 02-PRD.md PRD-OPS-004; 04-DATA_MODEL.md §4 | Deletion/archival behavior cannot be designed. | Product owner decision required. |
| F-33 | Offline/Sync | Conflict resolution is under-specified: 07-OFFLINE_SYNC.md §5 states policy principles (no last-write-wins, conflicts require explicit resolution) but defines no merge rules for independent additive records, no thresholds for "concurrent edits to the same important field", and no resolution workflow. | AMBIGUOUS | 07-OFFLINE_SYNC.md §5 | Conflict behavior cannot be implemented deterministically. | Product owner decision required. |
| F-34 | Commercial | Numeric business targets are OPEN: 01-PRODUCT_CHARTER.md §8 ends with "Numeric business targets (conversion, retention, latency SLOs, pricing) remain OPEN pending commercial decisions"; ADR lists "Pricing, subscription/billing, quotas, and tenant lifecycle policy" OPEN. | MISSING SPEC | 01-PRODUCT_CHARTER.md §8; 12-ADR_REGISTER.md OPEN DECISIONS | Commercial scope cannot be assessed. | Product owner decision required. |

---

## 4. Cross-document checks that passed (agreements, no conflict found)

The following points are consistently supported across documents and were **not** flagged:

- Tenant isolation is a foundational security property, not a UI filter (01-PRODUCT_CHARTER.md §6 principle 1; ADR-0003; 03-ARCHITECTURE.md §4; 05-SECURITY_RBAC.md §3).
- Documented, Observed, and Simulated information are never silently conflated (02-PRD.md §3; ADR-0006; 08-UX_PRODUCT_FLOWS.md §1).
- An IP address is not proof of reachability/online status (02-PRD.md PRD-AST-008; 04-DATA_MODEL.md invariant 6).
- Diagrams reference canonical domain records rather than duplicating them (ADR-0005; 02-PRD.md PRD-DWG-004).
- Discovery candidates are not accepted assets until human review (02-PRD.md §3; ADR-0011).
- Zabbix and future monitoring are read-only (01-PRODUCT_CHARTER.md §7 future; ADR-0012).
- Idempotency/outbox requirements are consistent across PRD-OFF-004, 07-OFFLINE_SYNC.md §3/§4, and 06-API_CONTRACT.md §3.
- Conflict handling forbids silent overwrite (02-PRD.md PRD-OFF-006; 07-OFFLINE_SYNC.md §5).
- Migration discipline: migrations immutable once applied (04-DATA_MODEL.md §5; 11-OPERATIONS_RELEASE.md §2).
- Audit records must not be editable by ordinary tenant roles (05-SECURITY_RBAC.md §6; 04-DATA_MODEL.md invariant 9).
- MVP/future separation is maintained: future roadmap does not expand Pilot scope (10-DELIVERY_ROADMAP.md).

---

## 5. Dependency map: open decisions vs blocking phases

| Open decision (from ADR OPEN DECISIONS / derived gaps) | Blocks phase |
|---|---|
| Multi-tenant membership model | Phase 1 (identity), Phase 6 (account/tenant switching) |
| Authentication provider, MFA, session lifetime, account recovery | Phase 1 |
| Exact role-permission matrix and custom roles | Phase 1 |
| Asset tag numbering/scope/concurrency | Phase 3 |
| Exact site/location hierarchy and supported location types | Phase 2 |
| Network/IP/VLAN schema details and IPv6 normalization; IP temporal history | Phase 3/4 |
| Detailed connection endpoint model | Phase 4 |
| Soft-delete/archive policy by entity | Phases 2–5 (referential integrity, OPS) |
| Diagram editor library and supported file formats/size limits | Phase 5 |
| Work-order states, assignment, closeout rules | Phase 5 |
| Offline dataset preparation and retention policy on shared devices | Phase 6 |
| Report templates and export formats | Phase 5/7 (RPT-001/002) |
| Hosting region, backup RPO/RTO, production SLOs | Phase 7 (and blocks Phase 1 environment choice) |
| Pricing, subscription/billing, quotas, tenant lifecycle policy | Phase 1 (tenant lifecycle for Journey A) |

Additional blocking gaps not in the ADR list: extensible technical attributes schema (Phase 3), drawing upload limits/formats (Phase 5), project–site relationship constraint design (Phase 2), comments/activity_events decision (all phases), connection endpoint semantics (Phase 4), search contract (all phases), pagination/error/versioning API contract (Phase 1), per-requirement acceptance criteria (all phases), test registry (all phases), technology baseline (Phase 1).

---

## 6. Bottom line

The pack is internally mostly coherent and well governed in intent, but it is **not implementation-ready**: 3 contradictions, 14 missing specifications, 15 ambiguous points, and 2 blocking gaps remain, and none of the open decisions has been resolved. No contradiction was silently resolved in this audit.
