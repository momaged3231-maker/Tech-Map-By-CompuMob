# Open Decisions Register

**Product:** TechMap by Compu Mob
**Scope:** Every decision that is required for MVP implementation but is not explicitly decided in the source documentation pack.
**Sources:** `12-ADR_REGISTER.md` (OPEN DECISIONS), `04-DATA_MODEL.md` §4 (Open schema decisions), `02-PRD.md` (explicit OPEN markers), plus cross-references noted per decision.
**Status convention:** All entries below are **OPEN**. None has been decided. No entry has been resolved by this review. Options listed under "Proposed options" are suggestions only and are not decisions.

---

## 1. Register table

| ID | Decision needed | Sources | Impact | Proposed options (non-binding) |
|---|---|---|---|---|
| D-01 | Multi-tenant membership: may a user belong to multiple tenants in the first release? | 02-PRD.md PRD-TEN-002; 12-ADR_REGISTER.md OPEN DECISIONS | Determines tenant membership model, tenant switching, offline account/tenant switching behavior | (a) single tenant per user; (b) multiple tenants per user with explicit membership context |
| D-02 | Authentication provider, MFA policy, session lifetime, account recovery, device/session management | 02-PRD.md PRD-AUTH-001; 05-SECURITY_RBAC.md §2; 12-ADR_REGISTER.md OPEN DECISIONS | Determines session handling, credential storage rules, and all phases | (a) managed auth provider (e.g., OAuth/OIDC); (b) self-built auth with password policy; MFA and recovery policies to be specified |
| D-03 | Exact role-permission matrix and custom roles | 05-SECURITY_RBAC.md §4; 12-ADR_REGISTER.md OPEN DECISIONS | Determines server-side authorization; without it, role labels are not behavior | A matrix mapping roles to permissions/resources, plus whether custom roles are supported |
| D-04 | Asset tag numbering, tenant scope, concurrency strategy, and deleted-tag reuse policy | 02-PRD.md PRD-AST-003; 04-DATA_MODEL.md §4; 12-ADR_REGISTER.md OPEN DECISIONS | Determines tag uniqueness constraints and allocation logic | Sequence allocation strategy; scope (tenant-wide vs per project); reuse policy for freed tags |
| D-05 | Exact site/location hierarchy and supported location types | 02-PRD.md PRD-LOC-001, PRD-LOC-002; 04-DATA_MODEL.md §2, §3; 12-ADR_REGISTER.md OPEN DECISIONS | Determines hierarchy schema, cycle/invalid parent-child prevention rules, and location CRUD behavior | Allowed levels (building/floor/room/rack/area, etc.); cycle rule definition |
| D-06 | Network/IP/VLAN schema details and IPv6 normalization rules | 02-PRD.md PRD-AST-006, PRD-NET-003; 04-DATA_MODEL.md §1; 12-ADR_REGISTER.md OPEN DECISIONS | Determines IP/VLAN entity attributes and validation rules | Normalization form (lowercase/compressed); family/version representation |
| D-07 | Whether IP address assignments require temporal history in the MVP | 04-DATA_MODEL.md §2; 12-ADR_REGISTER.md OPEN DECISIONS | Determines whether address assignments are mutable or append-only | (a) current assignment only; (b) temporal history from MVP |
| D-08 | Detailed connection endpoint model for patch panels, wall outlets, switch ports, and wireless links | 02-PRD.md PRD-NET-005; 04-DATA_MODEL.md §1, §2; 12-ADR_REGISTER.md OPEN DECISIONS | Determines endpoint cardinality, directionality, and validation | Endpoint types, cardinality (1..2), directionality rules |
| D-09 | Soft-delete/archive policy by entity | 04-DATA_MODEL.md §4; 02-PRD.md PRD-OPS-004 | Determines whether records are hard- or soft-deleted, and what "archived/cancelled" means | Per-entity policy and restore path |
| D-10 | Diagram editor library and supported file formats/size limits | 02-PRD.md PRD-DWG-001; 12-ADR_REGISTER.md OPEN DECISIONS | Determines upload validation and diagram editing implementation | Editor library choice; allowed MIME types; max file/page counts and sizes |
| D-11 | Work-order states, assignment model, and closeout rules | 02-PRD.md PRD-OPS-002; 04-DATA_MODEL.md §1; 12-ADR_REGISTER.md OPEN DECISIONS | Determines work order lifecycle and assignment rules | State machine; assignment model (user/site/asset); closeout/SLA fields |
| D-12 | Offline dataset preparation and retention policy on shared devices | 07-OFFLINE_SYNC.md §2; 12-ADR_REGISTER.md OPEN DECISIONS | Determines what is cached offline and what happens on logout/account switch | Dataset scope; retention; clear vs cryptographic isolation on account switch |
| D-13 | Exact report templates and export formats | 02-PRD.md PRD-RPT-002; 12-ADR_REGISTER.md OPEN DECISIONS | Determines report content, grouping, and export format | Template catalog; format (CSV/JSON/PDF); tenant scoping rules |
| D-14 | Hosting region, backup RPO/RTO, and production SLOs | 02-PRD.md NFR-PERF-001; 11-OPERATIONS_RELEASE.md §4; 12-ADR_REGISTER.md OPEN DECISIONS | Determines environment, backup, and performance targets | Region choice; backup schedule, retention, restore testing; SLO values from measured workload |
| D-15 | Pricing, subscription/billing, quotas, and tenant lifecycle policy | 01-PRODUCT_CHARTER.md §8; 12-ADR_REGISTER.md OPEN DECISIONS | Determines commercial scope; also needed for first-tenant setup journey | Packaging model; quota policy; tenant creation/activation flow |

Additional decisions derived from cross-document gaps (not listed in the ADR register):

| ID | Decision needed | Sources | Impact | Proposed options (non-binding) |
|---|---|---|---|---|
| D-16 | Are `comments` / `activity_events` modeled beyond audit events? | 04-DATA_MODEL.md §1 | Determines extra entities vs audit-only | (a) audit only; (b) comments plus activity events with distinct semantics |
| D-17 | Schema for "extensible technical attributes" on assets | 02-PRD.md PRD-AST-005 | Determines asset attribute capture | key/value; typed attributes constrained per asset type; JSONB column |
| D-18 | Which workflows are offline-approved ("Approved workflows can be performed offline", PRD-OFF-002) | 02-PRD.md PRD-OFF-002; 08-UX_PRODUCT_FLOWS.md Journey E | Determines offline-capable workflows and dataset preparation | Explicit workflow list with record types |
| D-19 | The "where required" obligation for the site/location hierarchy | 02-PRD.md PRD-LOC-001 | Determines whether hierarchy is mandatory for all sites in MVP | (a) mandatory everywhere; (b) optional per site |
| D-20 | Project–site relationship rules and constraint design | 02-PRD.md PRD-ORG-002, PRD-ORG-004; 04-DATA_MODEL.md §2 | Determines whether a project can only link sites of the same customer, and how it is enforced | Same-customer constraint with explicit SQL; allowed multiplicity |
| D-21 | Search contract (endpoint, parameters, result contract) | 06-API_CONTRACT.md §5 | Determines search behavior | Query parameters; filter allowlist; pagination |
| D-22 | API transport and exact DTO schemas; versioning/compatibility policy | 06-API_CONTRACT.md §2, §8; 03-ARCHITECTURE.md §3 | Determines whether REST, server actions/RPC, or another transport; how breaking changes are handled | REST with versioned OpenAPI; or server-action/RPC with contract registry |
| D-23 | Per-requirement acceptance criteria template | 02-PRD.md §5; 14-REQUIREMENTS_TRACEABILITY.md | Determines how acceptance is written for each requirement ID | Template per requirement (happy path, validation, security, negative, evidence) |
| D-24 | Canonical requirement ID scheme and traceability mapping | 02-PRD.md (PRD-xxx-NNN); 14-REQUIREMENTS_TRACEABILITY.md (bare IDs) | Determines traceability usability | Single scheme agreed by product owner |
| D-25 | Canonical terminology glossary | cross-document terminology drift (04-DATA_MODEL.md, 15-GLOSSARY.md) | Determines schema/entity naming consistency | Glossary revision with product owner |
| D-26 | Audit scope for authentication/session events | 02-PRD.md PRD-AUD-001; 05-SECURITY_RBAC.md §6 | Determines which auth events produce audit records | Explicit list of security-sensitive events |
| D-27 | Conflict resolution rules: merge semantics for independent additive records, concurrency thresholds, resolution workflow | 07-OFFLINE_SYNC.md §5 | Determines deterministic conflict handling | Merge rules per entity type; conflict thresholds; manual resolution flow |
| D-28 | First-tenant setup flow (tenant creation, profile configuration) | 08-UX_PRODUCT_FLOWS.md Journey A; D-15 | Determines tenant lifecycle implementation | Tenant provisioning steps and role assignment flow |

---

## 2. How this register was produced

---

## 3. Resolutions taken by Phase 2 slice A (pending product-owner review)

These entries were taken so the slice could ship. They are recorded as decisions, not as approvals, and each one says what it would cost to reverse.

| ID | Resolution | Record |
|---|---|---|
| D-20 | Project and site are many-to-many through `project_sites`; both sides must name the same customer, enforced by composite foreign keys. | ADR-0013 / `Phase-2-Domain/ADR_SLICE_A_STRUCTURE.md` ADR-P2-001 |
| D-05 | One self-referencing location tree per site, descriptive `kind`, parent constrained to the same site and tenant, cycles refused by trigger, eight-level cap. | ADR-0014 / `Phase-2-Domain/ADR_SLICE_A_STRUCTURE.md` ADR-P2-002 |
| D-03 (projects and locations only) | The ADR-P0-011 matrix extended unchanged to both resources. | ADR-0015 / `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-012 |
| D-04 | Asset tags come from one database sequence, `TM-` plus six digits, unique and immutable, never reused. | ADR-0016 / `Phase-2-Domain/ADR_SLICE_B_INVENTORY.md` ADR-P2-004 |
| D-06 | Addresses are Postgres `inet`, unique per interface, family derived by the database. | ADR-0017 / `ADR_SLICE_B_INVENTORY.md` ADR-P2-005 |
| D-07 | Current address assignment only; no temporal history in the MVP. | ADR-0018 / `ADR_SLICE_B_INVENTORY.md` ADR-P2-006 |
| D-03 (assets, interfaces, addresses only) | The ADR-P0-011 matrix extended unchanged. | ADR-0020 / `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-013 |
| D-03 (documents, diagrams only) | The ADR-P0-011 matrix extended unchanged. | ADR-0024 / `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-014 |
| D-08 | A connection has endpoint rows naming an interface or an asset at a unique position; two ends at creation, more later. | ADR-0025 / `Phase-2-Domain/ADR_SLICE_D_NETWORK.md` ADR-P2-013 |
| D-06 (VLAN part) | VLAN belongs to a site, number unique per site, referenced by segments of a matching site. | ADR-0026 / `ADR_SLICE_D_NETWORK.md` ADR-P2-014 |
| D-03 (networks, VLANs, connections only) | The ADR-P0-011 matrix extended unchanged. | ADR-0028 / `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-015 |
| D-09 | Archive is an `archived_at` timestamp on six record types; lists exclude archived rows unless asked; nothing is deleted. | ADR-0031 / `Phase-2-Domain/ADR_SLICE_E_MEMBERSHIP_ARCHIVE.md` ADR-P2-019 |
| D-03 (membership only) | Membership administration is owner and admin only, read included. | ADR-0033 / `ADR_PHASE0_APPROVED_DECISIONS.md` ADR-P0-016 |
The ADR OPEN DECISIONS list (12-ADR_REGISTER.md "OPEN DECISIONS") and 04-DATA_MODEL.md §4 (Open schema decisions) are authoritative for D-01…D-15. The additional entries (D-16…D-28) were derived from explicit OPEN markers and cross-document gaps recorded in `DOCUMENTATION_CONSISTENCY_AUDIT.md` (findings F-02, F-07, F-10, F-15, F-16, F-17, F-18, F-19, F-20, F-24, F-26, F-27, F-28, F-31, F-33) and from ambiguities in terminology and path design (F-21, F-30).

No decision in this register has been made and no approval has been granted for any of them.
