# Product Requirements Document (PRD)

**Product:** TechMap by Compu Mob  
**Version:** 1.0 baseline  
**Status:** Draft for consolidated approval

## 1. Product scope
TechMap is a multi-tenant SaaS platform for documenting, visualizing, and managing technology infrastructure across customers, projects, sites, assets, and networks. It will later extend to controlled discovery, monitoring, and intelligence.

## 2. Functional requirements

### A. Identity, tenants, and membership
- **PRD-AUTH-001:** Users can authenticate using the approved authentication method.
- **PRD-TEN-001:** Each tenant's business data is isolated from every other tenant at database and server boundaries.
- **PRD-TEN-002:** A user may belong to one or more tenants only if explicitly supported by the approved membership model; membership context must be explicit.
- **PRD-RBAC-001:** Server-side authorization is enforced for every protected read and write.
- **PRD-RBAC-002:** UI visibility is not considered authorization.
- **PRD-RBAC-003:** Tenant owners/admins can manage membership and role assignment within their permitted scope.
- **PRD-AUD-001:** Security-sensitive and business-critical mutations produce attributable audit events.

### B. Organization structure
- **PRD-ORG-001:** A tenant can manage customers.
- **PRD-ORG-002:** A customer can have multiple projects and sites, subject to the approved relationship rules.
- **PRD-ORG-003:** A project belongs to one customer.
- **PRD-ORG-004:** A project may cover multiple sites belonging to that same customer.
- **PRD-LOC-001:** Sites support a structured location hierarchy where required (for example buildings, floors, rooms, racks/areas).
- **PRD-LOC-002:** Location hierarchy must prevent cycles and invalid parent-child relationships.

### C. Asset and device registry
- **PRD-AST-001:** Authorized users can create, view, update, archive, and search assets.
- **PRD-AST-002:** Each asset has a stable unique identifier and a human-readable asset tag.
- **PRD-AST-003:** Asset tag format uses the `TM-` prefix; exact numbering/tenant scope and concurrency strategy are OPEN.
- **PRD-AST-004:** Assets can be assigned to a customer/project/site/location according to valid ownership rules.
- **PRD-AST-005:** Asset records support device category, manufacturer, model, serial number, status, notes, and extensible technical attributes.
- **PRD-AST-006:** An asset may have multiple network interfaces and multiple IPv4/IPv6 addresses; IP address must not be modeled as a single scalar field on the asset.
- **PRD-AST-007:** Asset lifecycle and provenance must be visible.
- **PRD-AST-008:** The system must not infer live availability/online status from the mere existence of an IP address.

### D. Network documentation
- **PRD-NET-001:** Users can document networks and network segments.
- **PRD-NET-002:** Users can document interfaces/ports associated with network-capable assets.
- **PRD-NET-003:** Users can associate IP addresses and VLAN references with the appropriate network/interface context.
- **PRD-NET-004:** Users can document physical and logical connections.
- **PRD-NET-005:** Connection endpoints must be validated and must not silently point to deleted or unauthorized records.
- **PRD-NET-006:** The application distinguishes documented connectivity from observed or suggested topology.
- **PRD-NET-007:** No automatic configuration changes are sent to customer equipment in MVP.

### E. Drawings and visualization
- **PRD-DWG-001:** Users can upload site drawings and supporting files within configured limits and allowed formats.
- **PRD-DWG-002:** Users can associate drawing pages/areas with sites, locations, and assets.
- **PRD-DWG-003:** Users can create and edit visual representations of infrastructure and connections.
- **PRD-DWG-004:** Diagram objects reference canonical domain records where applicable; diagrams must not become a disconnected duplicate database.
- **PRD-DWG-005:** The UI differentiates confirmed/documented objects from observed or simulated overlays.
- **PRD-DWG-006:** Drawing access follows tenant and resource authorization rules.

### F. Operational records
- **PRD-OPS-001:** Users can record maintenance and infrastructure changes.
- **PRD-OPS-002:** Work orders/field tasks are supported within the approved MVP scope.
- **PRD-OPS-003:** Attachments and activity history are linked to the relevant tenant-scoped records.
- **PRD-OPS-004:** Operational records preserve history; important records are archived/cancelled rather than destructively erased where auditability requires it.

### G. Offline PWA and synchronization
- **PRD-OFF-001:** The application provides an installable PWA experience.
- **PRD-OFF-002:** Approved workflows can be performed offline.
- **PRD-OFF-003:** Offline data is namespaced by tenant and user context and is not exposed across accounts on a shared device.
- **PRD-OFF-004:** Mutations are stored in a durable outbox with UUID operation identifiers and idempotency protection.
- **PRD-OFF-005:** Sync status is visible to the user.
- **PRD-OFF-006:** Conflicts are surfaced and resolved through explicit policies; the system must not silently overwrite meaningful concurrent changes.
- **PRD-OFF-007:** Failed sync operations remain inspectable and retryable without duplicate effects.

### H. Reports and exports
- **PRD-RPT-001:** Authorized users can produce useful infrastructure summaries and export supported reports.
- **PRD-RPT-002:** Exported reports respect the same tenant/resource access rules as the application.
- Exact report templates and formats are OPEN and must be finalized before implementation.

## 3. Information provenance
Every infrastructure fact must carry an information class:
- **Documented:** entered or explicitly confirmed by an authorized user.
- **Observed:** collected from a real-world observation or an approved integration, with source and timestamp.
- **Simulated:** generated by a model or simulation and never represented as actual state.

A future Discovery Candidate is not an accepted Asset until reviewed by an authorized human.

## 4. Non-functional requirements
- **NFR-SEC-001:** Enforce tenant isolation in database policies and server-side access paths.
- **NFR-SEC-002:** Validate input server-side; use least privilege for database/service credentials.
- **NFR-SEC-003:** Sensitive secrets are never stored in client-side code or browser storage.
- **NFR-REL-001:** Critical mutations are transactional and idempotent where retries are possible.
- **NFR-DATA-001:** Referential integrity is enforced by database constraints.
- **NFR-OFF-001:** Offline queue survives browser reload and temporary network loss.
- **NFR-OBS-001:** Errors and sync outcomes are observable without exposing secrets or sensitive tenant data.
- **NFR-ACC-001:** Core workflows support keyboard use and accessible labels/states.
- **NFR-PERF-001:** Performance targets must be defined through measured workload and agreed SLOs; do not invent targets.

## 5. Acceptance standard
A requirement is not complete because a page exists or a unit test passes. Completion requires:
1. requirement mapped to implementation;
2. server/database enforcement where applicable;
3. user workflow verification;
4. negative/security testing where relevant;
5. evidence attached to the release report.
