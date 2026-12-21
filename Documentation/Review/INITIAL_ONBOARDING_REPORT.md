# TechMap — Initial Onboarding Report

**Product:** TechMap by Compu Mob
**Status:** Working review of the initial documentation pack (read-only; no source documentation was modified)
**Date:** 21 December 2026
**Author role:** Principal Software Architect, Product Engineer, Technical Lead
**Review scope:** All 16 files in `Documentation/` (00-README through 15-GLOSSARY)

---

## 1. Purpose of this report

This report records my understanding of TechMap after reading the complete documentation pack, and it is one of four deliverables created in this review (`Documentation/Review/`):

- `INITIAL_ONBOARDING_REPORT.md` (this file)
- `DOCUMENTATION_CONSISTENCY_AUDIT.md`
- `OPEN_DECISIONS_REGISTER.md`
- `MVP_IMPLEMENTATION_READINESS.md`

This review is documentation-only. No application code, schema, migrations, framework initialization, package installation, deployment, or modification of existing source documentation was performed.

---

## 2. Source documents consumed

| # | File | Role |
|---|---|---|
| 00-README.md | Pack index, authority and precedence rules |
| 01-PRODUCT_CHARTER.md | Product identity, vision, users, principles, MVP exclusions, roadmap |
| 02-PRD.md | Functional requirements (PRD-xxx-xxx IDs), NFRs, acceptance standard |
| 03-ARCHITECTURE.md | Architectural style, logical components, tenant context, deployment, trust boundaries |
| 04-DATA_MODEL.md | Logical entities, relationships, invariants, open schema decisions, migration policy |
| 05-SECURITY_RBAC.md | Security objectives, auth/session, tenant isolation, RBAC baseline, audit, storage, threat model, release gates |
| 06-API_CONTRACT.md | Contract principles, resource groups, headers, response shape, pagination, concurrency, examples |
| 07-OFFLINE_SYNC.md | PWA client architecture, outbox operation, server processing, conflict policy, UX states, safety, required tests |
| 08-UX_PRODUCT_FLOWS.md | UX principles, navigation, core journeys A–F, required UI states, diagram UX, responsive/accessibility |
| 09-TEST_STRATEGY.md | Testing pyramid, environment rules, foundation/module/offline gates, evidence rules, defect severity |
| 10-DELIVERY_ROADMAP.md | Phase 0–7, future roadmap, execution method (vertical slices) |
| 11-OPERATIONS_RELEASE.md | Environments, DB change policy, deployment sequence, backups/recovery, observability, incident response, release checklist |
| 12-ADR_REGISTER.md | ADR-0001…ADR-0012 and the OPEN DECISIONS list |
| 13-AGENT_PLAYBOOK.md | Binding agent rules, vertical-slice method, stop-and-ask conditions |
| 14-REQUIREMENTS_TRACEABILITY.md | Requirement ID → phase → evidence index (starting index only) |
| 15-GLOSSARY.md | Shared domain language |

---

## 3. Product understanding

### 3.1 What TechMap is

TechMap is a multi-tenant SaaS platform (Compu Mob product) for documenting, visualizing, and managing technology infrastructure. It provides a structured **system of record** for documented infrastructure: what exists, where it exists, how it is connected, what is known about it, and how it changes over time.

The product promise is stated in 01-PRODUCT_CHARTER.md §4: *"TechMap provides a structured system of record for documented infrastructure and a controlled path toward discovery, monitoring, and intelligence. It must distinguish verified facts from observations and simulations."*

### 3.2 Who its users are

From 01-PRODUCT_CHARTER.md §5:

- **SaaS Platform Operator** — operates the TechMap service and tenant lifecycle.
- **Tenant Owner/Admin** — configures an organization's workspace, members, and access.
- **IT Manager** — oversees sites, projects, assets, networks, and reports.
- **Network/Systems Engineer** — documents devices, interfaces, addressing, and connections.
- **Field Technician** — captures site information, drawings, work activity, and offline changes.
- **Auditor/Read-only user** — reviews approved information and activity without changing it.

### 3.3 The problem it solves

01-PRODUCT_CHARTER.md §3: infrastructure knowledge is fragmented across spreadsheets, drawings, technicians' memories, tickets, and vendor tools; these sources drift out of date, are hard to audit, and rarely describe physical and logical relationships together.

### 3.4 MVP must deliver

From 01-PRODUCT_CHARTER.md §7 (Pilot/MVP) and the PRD functional requirement groups:

- Multi-tenant SaaS foundation and membership/RBAC (PRD-AUTH-001, PRD-TEN-001/002, PRD-RBAC-001…003, PRD-AUD-001).
- Customer, project, site, and location structure (PRD-ORG-001…004, PRD-LOC-001/002).
- Asset/device registry and metadata (PRD-AST-001…008).
- Network documentation: interfaces/ports, IP addresses, VLAN references, physical/logical connections (PRD-NET-001…007).
- Interactive diagrams and site drawings/attachments (PRD-DWG-001…006).
- Activity/audit history and operational records/work orders as specified in the PRD (PRD-OPS-001…004).
- Offline-capable PWA with local queue and synchronization (PRD-OFF-001…007).
- Basic reports/exports where defined in the PRD (PRD-RPT-001/002).

Non-functional requirements for the MVP are in 02-PRD.md §4 (NFR-SEC-001…003, NFR-REL-001, NFR-DATA-001, NFR-OFF-001, NFR-OBS-001, NFR-ACC-001; NFR-PERF-001 explicitly defers performance targets).

### 3.5 Explicit exclusions (Pilot / MVP)

From 01-PRODUCT_CHARTER.md §7 "Not in Pilot / MVP" and ADR-0009:

- Full ERP or inventory/warehouse management.
- Client-facing portal.
- VMS/NVR operation or video management.
- Automatic configuration changes to routers, switches, cameras, or other customer equipment.
- Live network discovery/monitoring collector.
- Packet-level network simulation.
- Storing customer device administrator passwords in the initial release (ADR-0007).

### 3.6 Future roadmap

From 01-PRODUCT_CHARTER.md §7 "Future roadmap", ADR-0010/0011/0012, and 10-DELIVERY_ROADMAP.md "Future roadmap":

- Windows Service Discovery Collector only (may run inside the customer network or on a Compu Mob server per ADR-0010).
- Discovery ingestion into a review queue; newly discovered devices are Candidates until a human accepts, merges, or rejects them (ADR-0011).
- Device fingerprinting and topology suggestions.
- Zabbix integration in read-only mode (ADR-0012).
- Monitoring and infrastructure intelligence after the discovery foundation is proven.
- Each future capability needs its own PRD/ADR, threat model, tests, and release gate (10-DELIVERY_ROADMAP.md).

---

## 4. Assumptions that are not explicitly supported by the documentation

The following assumptions are required for implementation but are not explicitly decided anywhere in the pack. I am reporting them; I am not resolving them.

| # | Assumption / gap | Sources |
|---|---|---|
| A1 | A source repository exists and its exact framework/runtime versions can be confirmed. 03-ARCHITECTURE.md §3 says "Confirm exact framework/runtime versions from the repository during implementation audit", but no repository is present in the workspace. | 03-ARCHITECTURE.md §3 |
| A2 | An authentication method is "approved". PRD-AUTH-001 says "Users can authenticate using the approved authentication method", but the ADR open decisions list "Authentication provider, MFA, session duration, and account recovery" as OPEN. | 02-PRD.md PRD-AUTH-001; 12-ADR_REGISTER.md OPEN DECISIONS |
| A3 | The tenancy/membership model (single-tenant user vs multi-tenant user in first release). PRD-TEN-002 makes membership conditional on "the approved membership model"; ADR lists it OPEN. | 02-PRD.md PRD-TEN-002; 12-ADR_REGISTER.md OPEN DECISIONS |
| A4 | A permission matrix exists. 05-SECURITY_RBAC.md §4 says the proposed baseline roles are provisional and "final permissions must be approved in a permission matrix"; ADR lists it OPEN. | 05-SECURITY_RBAC.md §4; 12-ADR_REGISTER.md OPEN DECISIONS |
| A5 | Asset tag numbering, tenant scope, and concurrency strategy. PRD-AST-003: "Asset tag format uses the `TM-` prefix; exact numbering/tenant scope and concurrency strategy are OPEN." | 02-PRD.md PRD-AST-003; 04-DATA_MODEL.md §4; 12-ADR_REGISTER.md OPEN DECISIONS |
| A6 | The exact site/location hierarchy model (which levels exist, cycle/invalid parent-child prevention rules). PRD-LOC-001 says hierarchy is required "where required (for example buildings, floors, rooms, racks/areas)"; PRD-LOC-002 requires cycle/invalid relationship prevention; ADR lists "Exact site/location hierarchy and supported location types" OPEN. | 02-PRD.md PRD-LOC-001/002; 04-DATA_MODEL.md §2/§3; 12-ADR_REGISTER.md OPEN DECISIONS |
| A7 | The detailed connection endpoint model (patch panels, wall outlets, switch ports, wireless links). 04-DATA_MODEL.md lists `connection_endpoints` and states "Asset/interface endpoints participate in physical/logical connections", but ADR lists "Detailed connection endpoint model for patch panels, wall outlets, switch ports, and wireless links" OPEN. | 04-DATA_MODEL.md §1/§2; 12-ADR_REGISTER.md OPEN DECISIONS |
| A8 | Whether IP address assignments require temporal history in the MVP. 04-DATA_MODEL.md: "Interface 1—N IP assignments over time where history is required"; ADR lists "Whether IP address assignments require temporal history from MVP" OPEN. | 04-DATA_MODEL.md §2; 12-ADR_REGISTER.md OPEN DECISIONS |
| A9 | Report templates and export formats. PRD-RPT-002: "Exact report templates and formats are OPEN and must be finalized before implementation." | 02-PRD.md PRD-RPT-002; 12-ADR_REGISTER.md OPEN DECISIONS |
| A10 | Which workflows are offline-approved ("Approved workflows can be performed offline", PRD-OFF-002) and the offline dataset preparation/retention policy on shared devices (ADR OPEN DECISIONS; 07-OFFLINE_SYNC.md §2 "according to the approved device policy"). | 02-PRD.md PRD-OFF-002; 07-OFFLINE_SYNC.md §2; 12-ADR_REGISTER.md OPEN DECISIONS |
| A11 | The schema for "extensible technical attributes" on assets (PRD-AST-005). | 02-PRD.md PRD-AST-005 |
| A12 | Drawing upload limits and allowed formats ("within configured limits and allowed formats", PRD-DWG-001). | 02-PRD.md PRD-DWG-001 |
| A13 | Work-order scope, states, assignment model, and closeout rules ("Work orders/field tasks are supported within the approved MVP scope", PRD-OPS-002; ADR OPEN DECISIONS). | 02-PRD.md PRD-OPS-002; 12-ADR_REGISTER.md OPEN DECISIONS |
| A14 | The API transport and exact DTO schemas; versioning/compatibility policy. 06-API_CONTRACT.md §2 says resource groups are "logical... not a mandate to use REST if the existing framework uses server actions/RPC", and §8 says OpenAPI should be generated "once transport and exact DTOs are selected"; 03-ARCHITECTURE.md §3 mentions a previous Next.js/Supabase baseline. | 06-API_CONTRACT.md §2, §8; 03-ARCHITECTURE.md §3 |
| A15 | Whether `comments` / `activity_events` are modeled beyond audit events (04-DATA_MODEL.md: "only if needed beyond audit events; avoid duplicating audit semantics"). | 04-DATA_MODEL.md §1 |
| A16 | Hosting region, backup RPO/RTO, and production SLOs (NFR-PERF-001: "Performance targets must be defined through measured workload and agreed SLOs; do not invent targets"; 11-OPERATIONS_RELEASE.md §4; ADR OPEN DECISIONS). | 02-PRD.md NFR-PERF-001; 11-OPERATIONS_RELEASE.md §4; 12-ADR_REGISTER.md OPEN DECISIONS |
| A17 | The obligation of the location hierarchy ("where required" in PRD-LOC-001). | 02-PRD.md PRD-LOC-001 |
| A18 | Pricing, subscription/billing, quotas, and tenant lifecycle policy (01-PRODUCT_CHARTER.md §8 last line; ADR OPEN DECISIONS). | 01-PRODUCT_CHARTER.md §8; 12-ADR_REGISTER.md OPEN DECISIONS |
| A19 | The first-tenant setup journey requires a tenant creation flow, but tenant lifecycle policy is OPEN. | 08-UX_PRODUCT_FLOWS.md Journey A; 12-ADR_REGISTER.md OPEN DECISIONS |

---

## 5. Method

Every file in `Documentation/` was read in full. No file was edited. The findings, open decisions, and readiness assessment are recorded in the companion deliverables:

- `Documentation/Review/DOCUMENTATION_CONSISTENCY_AUDIT.md`
- `Documentation/Review/OPEN_DECISIONS_REGISTER.md`
- `Documentation/Review/MVP_IMPLEMENTATION_READINESS.md`

Per the README authority rules (00-README.md "Authority and precedence"), nothing in this review is treated as an approved product decision.

---

## 6. Summary

The documentation pack is a coherent, well-structured specification baseline with explicit open markers, but it is **not yet sufficient to begin implementation**: a number of decisions (auth provider, membership model, permission matrix, asset tag rules, location hierarchy, connection endpoint model, IP history, report formats, offline dataset rules, work-order rules, and technology/hosting baseline) are marked OPEN or left unstated, and several cross-document references (requirement IDs, report scope, baseline completeness claims) are inconsistent. Architecture finalization is therefore blocked pending product-owner decisions.
