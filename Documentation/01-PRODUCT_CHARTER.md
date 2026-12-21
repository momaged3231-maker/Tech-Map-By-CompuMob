# Product Charter

## 1. Product identity
**Name:** TechMap  
**Owner/brand:** Compu Mob  
**Category:** Multi-tenant technology infrastructure documentation and intelligence SaaS.

## 2. Vision
Give organizations one trustworthy, continuously maintainable representation of their technology estate: what exists, where it exists, how it is connected, what is known about it, and how it changes over time.

## 3. Problem
Infrastructure knowledge is fragmented across spreadsheets, drawings, technicians' memories, tickets, and vendor tools. These sources drift out of date, are hard to audit, and rarely describe physical and logical relationships together.

## 4. Product promise
TechMap provides a structured system of record for documented infrastructure and a controlled path toward discovery, monitoring, and intelligence. It must distinguish verified facts from observations and simulations.

## 5. Primary users
- **SaaS Platform Operator:** operates the TechMap service and tenant lifecycle.
- **Tenant Owner/Admin:** configures an organization's workspace, members, and access.
- **IT Manager:** oversees sites, projects, assets, networks, and reports.
- **Network/Systems Engineer:** documents devices, interfaces, addressing, and connections.
- **Field Technician:** captures site information, drawings, work activity, and offline changes.
- **Auditor/Read-only user:** reviews approved information and activity without changing it.

## 6. Core principles
1. Tenant isolation is a foundational security property, not a UI filter.
2. The application must be useful before automatic discovery exists.
3. Every important fact has provenance, author/time, and a lifecycle.
4. Documented, Observed, and Simulated information are never silently conflated.
5. Offline work must be explicit, recoverable, and conflict-aware.
6. Human review is required before discovered devices become accepted assets.
7. Read-only integrations must remain read-only.
8. Prefer a small number of complete, tested workflows over many incomplete screens.

## 7. Release boundaries
### Pilot / MVP
- Multi-tenant SaaS foundation and membership/RBAC.
- Customer, project, site, and location structure.
- Asset/device registry and metadata.
- Network documentation: interfaces, IPs, VLAN references, and physical/logical connections.
- Interactive diagrams and site drawings/attachments.
- Activity/audit history and operational records/work orders as specified in PRD.
- Offline-capable PWA with local queue and synchronization.
- Basic reports/export where defined in the PRD.

### Not in Pilot / MVP
- Full ERP or inventory/warehouse management.
- Client-facing portal.
- VMS/NVR operation or video management.
- Automatic configuration changes to routers, switches, cameras, or other customer equipment.
- Live network discovery/monitoring collector.
- Packet-level network simulation.
- Storing customer device administrator passwords in the initial release.

### Future roadmap
- Windows Service Discovery Collector only.
- Deployment either inside the customer network or on a Compu Mob server, selected per customer architecture.
- Discovery ingestion into a review queue.
- Newly discovered devices are Candidates until a human accepts, merges, or rejects them.
- Device fingerprinting and topology suggestions.
- Zabbix integration in read-only mode.
- Monitoring and infrastructure intelligence after the discovery foundation is proven.

## 8. Success measures
- A tenant can securely manage its own members and infrastructure without cross-tenant access.
- A technician can complete the core site/asset documentation workflow.
- A user can understand the physical/logical relationship of documented infrastructure.
- Offline changes survive reload/restart and synchronize without silent loss or duplicate operations.
- Every critical mutation is attributable and auditable.
- Release gates are supported by reproducible evidence, not claims.

Numeric business targets (conversion, retention, latency SLOs, pricing) remain OPEN pending commercial decisions.
