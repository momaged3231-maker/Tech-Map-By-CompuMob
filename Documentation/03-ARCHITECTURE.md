# System Architecture

## 1. Architectural style
Modular web application with explicit domain boundaries, API contracts, tenant-scoped persistence, and an offline-capable PWA. Prefer a modular monolith for the initial product unless measured needs justify service extraction. Avoid premature microservices.

## 2. Logical components
- Web/PWA client: navigation, forms, diagrams, offline cache, local outbox.
- Application/API layer: authentication context, authorization, validation, use cases, idempotency.
- Domain modules: Identity/Tenancy, Customers/Projects/Sites, Assets, Network, Drawings, Operations, Audit, Sync.
- PostgreSQL: canonical relational data, constraints, tenant isolation policies.
- Object storage: drawings and attachments with private-by-default access.
- Background processing: sync processing and later discovery ingestion/report jobs.
- Observability: structured logs, metrics, traces, audit events.

## 3. Technology baseline
The previous implementation context used Next.js and Supabase/PostgreSQL. These are the working baseline, not an excuse to preserve unsafe design. Confirm exact framework/runtime versions from the repository during implementation audit. Avoid choosing new infrastructure until current capabilities and hosting constraints are verified.

## 4. Tenant context
Every request must resolve an authenticated principal and an authorized active tenant/membership context. The server derives tenant identity from trusted membership/session context, never from an untrusted client-supplied tenant ID alone. All queries and mutations are scoped and database policies provide defense in depth.

## 5. Domain boundaries
- Identity & Tenancy
- Customer & Project Management
- Site & Location Management
- Asset Registry
- Network Documentation
- Drawings & Visualization
- Operations & Work Orders
- Audit & Activity
- Offline Sync
- Future Discovery & Monitoring

Modules communicate through defined application services/contracts, not arbitrary cross-module table access.

## 6. Deployment model
### SaaS core
Hosted web application, API, PostgreSQL, private object storage, background jobs, monitoring.

### Future discovery collector
A Windows Service only. It may be installed inside a customer's network or run on a Compu Mob server according to the customer's approved connectivity model. It communicates outbound to an authenticated ingestion endpoint. It does not receive permission to change network device configuration.

## 7. Trust boundaries
- Browser to API.
- API to database.
- API to object storage.
- Tenant A to Tenant B.
- Future Collector to ingestion API.
- External read-only monitoring provider to TechMap.

Each boundary requires authentication, authorization, validation, logging, and failure handling.

## 8. Design rules
- Canonical records live in the relational domain model; diagrams reference them.
- No business authorization solely in React/client code.
- No service-role credential in browser bundles.
- No direct object-storage public exposure for tenant files.
- No background job without tenant context and idempotency strategy.
- Do not treat cached/offline data as current server truth.
- Keep discovery/monitoring adapters isolated from MVP core.
