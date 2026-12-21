# Delivery Roadmap

## Phase 0 — Specification & repository reality
Deliverables: approved documentation baseline, repository inventory, requirements traceability, architecture assessment, risk register, open-decision register.
Exit: user approves baseline and implementation plan.

## Phase 1 — Foundation
Identity, tenant lifecycle, membership, RBAC, RLS, audit, private storage, migration discipline.
Exit: Foundation Gate passes on real isolated PostgreSQL/Supabase environment.

## Phase 2 — Business structure
Customers, projects, sites, locations, membership-aware workflows.
Exit: full CRUD journeys, relationship invariants, tenant-negative tests.

## Phase 3 — Asset registry
Asset lifecycle, tags, categories, interfaces, multiple IP assignments, provenance.
Exit: field-ready asset documentation journey passes E2E.

## Phase 4 — Network documentation
Networks, VLAN references, endpoints, physical/logical connections, topology representation.
Exit: validated network documentation and diagram journey.

## Phase 5 — Drawings & operations
Site drawings, attachments, diagram editing, work orders, maintenance, reports.
Exit: complete site documentation and operational workflow.

## Phase 6 — Offline PWA
IndexedDB, outbox, idempotency, conflict UX, account isolation.
Exit: offline gate passes including interrupted sync and account switching.

## Phase 7 — Pilot hardening and release
Security review, performance baseline, backup/recovery validation, production smoke, support/runbooks.
Exit: signed release checklist and live verification.

## Future roadmap — Discovery & Monitoring
A. Discovery architecture and threat model.
B. Windows Service Collector.
C. Secure ingestion and discovery runs.
D. Candidate review/accept/merge/reject.
E. Fingerprinting and topology suggestions.
F. Zabbix read-only integration.
G. Monitoring and infrastructure intelligence.

Future roadmap does not expand Pilot scope automatically. Each capability needs its own PRD/ADR, threat model, tests, and release gate.

## Execution method
Build vertical slices: database/domain → server contract → authorization → UI → E2E → evidence. Do not build all backend first or all frontend first. Define API contracts before parallel implementation.
