# Architecture Decision Records (ADR) Register

## ADR-0001 — Product identity and ownership
**Decision:** Product name is TechMap; it is a Compu Mob product.  
**Status:** Accepted.

## ADR-0002 — Web/PWA delivery
**Decision:** Deliver as a web application with installable PWA and offline synchronization.  
**Status:** Accepted.

## ADR-0003 — Tenant isolation
**Decision:** Tenant isolation must be enforced at database/RLS and server/API layers; UI filtering is insufficient.  
**Status:** Accepted.

## ADR-0004 — Canonical asset identity
**Decision:** Each managed device is represented as a canonical asset with location and explicit relationships.  
**Status:** Accepted.

## ADR-0005 — Diagram-to-domain linkage
**Decision:** Editable drawings/diagrams should reference canonical records where possible, rather than becoming an independent source of truth.  
**Status:** Accepted.

## ADR-0006 — Provenance separation
**Decision:** Documented, Observed, and Simulated information must remain distinguishable. Simulation is not monitoring.  
**Status:** Accepted.

## ADR-0007 — Device credential handling
**Decision:** Do not store customer device administrator passwords in the initial product baseline.  
**Status:** Accepted.

## ADR-0008 — Offline operation model
**Decision:** Use durable local storage and an outbox with UUID/idempotency and explicit conflict handling.  
**Status:** Accepted.

## ADR-0009 — Pilot scope exclusions
**Decision:** No ERP/full inventory, client portal, VMS/NVR operation, automatic device configuration, live discovery, or packet-level simulation in Pilot.  
**Status:** Accepted for Pilot.

## ADR-0010 — Future discovery collector
**Decision:** Future discovery uses a Windows Service Collector only. It may run inside the customer network or on a Compu Mob server according to customer deployment choice.  
**Status:** Accepted for future roadmap; not Pilot implementation authorization.

## ADR-0011 — Candidate review
**Decision:** Newly discovered devices enter a Candidate state and require human review before becoming accepted assets.  
**Status:** Accepted for future discovery.

## ADR-0012 — Read-only monitoring integration
**Decision:** Zabbix integration is planned as read-only.  
**Status:** Accepted for future roadmap.

## OPEN DECISIONS
- Multi-tenant membership: single-tenant user vs multi-tenant user in first release.
- Exact role-permission matrix and custom roles.
- Authentication provider, MFA, session duration, and account recovery.
- Asset tag sequence scope and format beyond `TM-` prefix.
- Exact site/location hierarchy and supported location types.
- Network/IP/VLAN schema details and IPv6 normalization rules.
- Diagram editor library and supported file formats/size limits.
- Work-order states, assignment, and closeout rules.
- Offline dataset preparation and retention policy on shared devices.
- Report templates and export formats.
- Hosting region, backup RPO/RTO, and production SLOs.
- Pricing, subscription/billing, quotas, and tenant lifecycle policy.
