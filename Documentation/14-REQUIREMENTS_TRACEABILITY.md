# Requirements Traceability Matrix — Initial Baseline

| ID | Requirement | Phase | Verification evidence |
|---|---|---:|---|
| AUTH-001 | Secure authentication/session lifecycle | 1 | Auth integration and session E2E |
| TEN-001 | Tenant data isolation | 1 | Cross-tenant DB/API negative tests |
| RBAC-001 | Server-side permission enforcement | 1 | Permission matrix integration tests |
| AUD-001 | Attributable append-only audit | 1 | Mutation-to-audit tests and DB privilege review |
| ORG-001 | Customer management | 2 | Customer CRUD E2E |
| ORG-002 | Project belongs to one customer | 2 | FK/constraint and API tests |
| ORG-003 | Project may associate to multiple same-customer sites | 2 | Relationship invariant tests |
| LOC-001 | Hierarchical site locations | 2 | Tree CRUD and cycle prevention tests |
| AST-001 | Asset lifecycle management | 3 | Asset workflow E2E |
| AST-002 | TM-prefixed asset tag | 3 | Concurrent allocation and uniqueness tests |
| AST-003 | Multiple IPs through interfaces | 3 | Interface/IP integration tests |
| AST-004 | Asset provenance and lifecycle | 3 | UI/API persistence tests |
| NET-001 | Network/segment documentation | 4 | Network CRUD E2E |
| NET-002 | Physical/logical connections | 4 | Endpoint validation tests |
| DWG-001 | Private drawing upload and association | 5 | Storage isolation and upload tests |
| DWG-002 | Diagram elements link canonical records | 5 | Referential integrity and editor E2E |
| OPS-001 | Work orders and maintenance records | 5 | Assignment and closeout E2E |
| OFF-001 | Durable offline outbox | 6 | Reload/interruption tests |
| OFF-002 | Idempotent sync retries | 6 | Duplicate submission tests |
| OFF-003 | Explicit conflict handling | 6 | Concurrent edit tests |
| RPT-001 | Authorized reports/exports | 5/7 | Tenant-scoped export tests |
| DISC-001 | Windows discovery collector | Future | Collector security and ingestion tests |
| DISC-002 | Candidate review before asset acceptance | Future | Candidate workflow E2E |
| MON-001 | Zabbix read-only integration | Future | Read-only credential and mutation-denial tests |

This matrix is a starting index. Each requirement must be expanded into detailed acceptance criteria and linked to actual test IDs, code paths, and release evidence during implementation.
