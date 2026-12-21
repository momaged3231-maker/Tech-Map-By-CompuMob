# D-24 Requirement ID Mapping

**Status:** APPROVED decision recorded (2026-12-21). Mapping artifact created (documentation only).
**Canonical scheme:** `PRD-<AREA>-<NNN>` for product requirements. `NFR-<AREA>-<NNN>` for non-functional requirements. Existing future IDs (`DISC-*`, `MON-*`) are mapped as legacy until a canonical PRD/NFR/FRM decision is explicitly made.
**Rules (approved):** IDs remain stable when titles or document locations change. Maintain legacy-to-canonical mapping.

## Known mapping (from source docs)

| Canonical ID | Legacy / source ID(s) | Title (source) | Source | Notes |
|---|---|---|---|---|
| PRD-AUTH-001 | AUTH-001 (traceability) | Secure authentication/session lifecycle | 02-PRD.md §2 A; 14-REQUIREMENTS_TRACEABILITY.md | Canonical already PRD-prefixed in PRD |
| PRD-TEN-001 | TEN-001 | Tenant data isolation | 02-PRD.md §2 A; 14 traceability |  |
| PRD-TEN-002 | (no traceability row) | Multi-tenant membership conditional on approved model | 02-PRD.md §2 A | Traceability gap (F-02) |
| PRD-RBAC-001 | RBAC-001 | Server-side permission enforcement | 02-PRD.md §2 A; 14 traceability |  |
| PRD-RBAC-002 | (no traceability row) | UI visibility is not authorization | 02-PRD.md §2 A | Gap |
| PRD-RBAC-003 | (no traceability row) | Tenant admins manage membership/roles within scope | 02-PRD.md §2 A | Gap |
| PRD-AUD-001 | AUD-001 | Attributable append-only audit | 02-PRD.md §2 A; 14 traceability |  |
| PRD-ORG-001 | ORG-001 | Customer management | 02-PRD.md §2 B; 14 traceability |  |
| PRD-ORG-002 | (no traceability row) | Customer can have multiple projects and sites | 02-PRD.md §2 B | Gap |
| PRD-ORG-003 | ORG-002 (traceability label mismatch) | Project belongs to one customer | 02-PRD.md §2 B; 14 traceability | **F-01 mismatch**: traceability ORG-002 maps to PRD-ORG-003 |
| PRD-ORG-004 | ORG-003 (traceability label mismatch) | Project may associate to multiple same-customer sites | 02-PRD.md §2 B; 14 traceability | **F-01 mismatch** |
| PRD-LOC-001 | LOC-001 | Hierarchical site locations | 02-PRD.md §2 B; 14 traceability |  |
| PRD-LOC-002 | (no traceability row) | Location hierarchy prevents cycles/invalid parents | 02-PRD.md §2 B | Gap |
| PRD-AST-001 | AST-001 | Asset lifecycle management | 02-PRD.md §2 C; 14 traceability |  |
| PRD-AST-002 | (partial traceability row AST-002) | Stable unique identifier and human-readable asset tag | 02-PRD.md §2 C | Traceability AST-002 title focuses on TM prefix |
| PRD-AST-003 | AST-002 (traceability) | Asset tag format uses TM- prefix; numbering/scope/concurrency OPEN | 02-PRD.md §2 C; 14 traceability | Label mismatch |
| PRD-AST-004 | (no traceability row) | Asset assignment to customer/project/site/location by valid rules | 02-PRD.md §2 C | Gap |
| PRD-AST-005 | (no traceability row) | Asset fields and extensible technical attributes | 02-PRD.md §2 C | Gap |
| PRD-AST-006 | AST-003 (traceability) | Multiple network interfaces and multiple IPv4/IPv6 addresses | 02-PRD.md §2 C; 14 traceability | Label mismatch |
| PRD-AST-007 | AST-004 (traceability) | Asset lifecycle and provenance visible | 02-PRD.md §2 C; 14 traceability | Label mismatch |
| PRD-AST-008 | (no traceability row) | Do not infer live availability from IP existence | 02-PRD.md §2 C | Gap |
| PRD-NET-001 | NET-001 | Network/segment documentation | 02-PRD.md §2 D; 14 traceability |  |
| PRD-NET-002 | (no traceability row) | Document interfaces/ports associated with assets | 02-PRD.md §2 D | Gap |
| PRD-NET-003 | (no traceability row) | Associate IPs/VLAN references with network/interface context | 02-PRD.md §2 D | Gap |
| PRD-NET-004 | (no traceability row) | Document physical and logical connections | 02-PRD.md §2 D | Gap |
| PRD-NET-005 | NET-002 (traceability) | Connection endpoints validated; no silent invalid references | 02-PRD.md §2 D; 14 traceability | Label mismatch |
| PRD-NET-006 | (no traceability row) | Distinguish documented connectivity from observed/suggested | 02-PRD.md §2 D | Gap |
| PRD-NET-007 | (no traceability row) | No automatic configuration changes in MVP | 02-PRD.md §2 D | Gap |
| PRD-DWG-001 | DWG-001 | Private drawing upload and association | 02-PRD.md §2 E; 14 traceability |  |
| PRD-DWG-002 | (no traceability row) | Associate drawing pages/areas with sites/locations/assets | 02-PRD.md §2 E | Gap |
| PRD-DWG-003 | (no traceability row) | Create/edit visual representations of infrastructure/connections | 02-PRD.md §2 E | Gap |
| PRD-DWG-004 | DWG-002 (traceability) | Diagram objects reference canonical domain records | 02-PRD.md §2 E; 14 traceability | Label mismatch |
| PRD-DWG-005 | (no traceability row) | UI differentiates confirmed/documented vs observed/simulated overlays | 02-PRD.md §2 E | Gap |
| PRD-DWG-006 | (no traceability row) | Drawing access follows tenant/resource authorization | 02-PRD.md §2 E | Gap |
| PRD-OPS-001 | OPS-001 (traceability) | Record maintenance and infrastructure changes | 02-PRD.md §2 F; 14 traceability |  |
| PRD-OPS-002 | OPS-001 (traceability, partial) | Work orders/field tasks supported within approved MVP scope | 02-PRD.md §2 F; 14 traceability | Traceability combines OPS items |
| PRD-OPS-003 | (no traceability row) | Attachments and activity history linked to tenant-scoped records | 02-PRD.md §2 F | Gap |
| PRD-OPS-004 | (no traceability row) | History preserved; archive/cancel rather than destructive erase where auditability requires | 02-PRD.md §2 F | Gap |
| PRD-OFF-001 | (no traceability row) | Installable PWA experience | 02-PRD.md §2 G | Gap |
| PRD-OFF-002 | (no traceability row) | Approved workflows performed offline | 02-PRD.md §2 G | Gap |
| PRD-OFF-003 | (no traceability row) | Offline data namespaced by tenant/user; no cross-account exposure | 02-PRD.md §2 G | Gap |
| PRD-OFF-004 | OFF-001 (traceability) | Durable outbox with UUID/idempotency | 02-PRD.md §2 G; 14 traceability | Label mismatch |
| PRD-OFF-005 | (no traceability row) | Sync status visible to user | 02-PRD.md §2 G | Gap |
| PRD-OFF-006 | OFF-003 (traceability) | Explicit conflict handling; no silent overwrite | 02-PRD.md §2 G; 14 traceability | Label mismatch |
| PRD-OFF-007 | OFF-002 (traceability) | Failed sync operations inspectable/retryable without duplicate effects | 02-PRD.md §2 G; 14 traceability | Label mismatch |
| PRD-RPT-001 | RPT-001 (traceability) | Authorized users can produce/export supported reports | 02-PRD.md §2 H; 14 traceability |  |
| PRD-RPT-002 | (no traceability row) | Exports respect same tenant/resource access rules | 02-PRD.md §2 H | Gap |
| NFR-SEC-001 | (no traceability row) | Enforce tenant isolation in DB policies and server-side access paths | 02-PRD.md §4 | NFR gap |
| NFR-SEC-002 | (no traceability row) | Validate input server-side; least privilege credentials | 02-PRD.md §4 | Gap |
| NFR-SEC-003 | (no traceability row) | Secrets never stored in client code/browser storage | 02-PRD.md §4 | Gap |
| NFR-REL-001 | (no traceability row) | Critical mutations transactional and idempotent where retries possible | 02-PRD.md §4 | Gap |
| NFR-DATA-001 | (no traceability row) | Referential integrity enforced by database constraints | 02-PRD.md §4 | Gap |
| NFR-OFF-001 | (no traceability row) | Offline queue survives reload and temporary network loss | 02-PRD.md §4 | Gap |
| NFR-OBS-001 | (no traceability row) | Errors and sync outcomes observable without exposing secrets/sensitive data | 02-PRD.md §4 | Gap |
| NFR-ACC-001 | (no traceability row) | Core workflows support keyboard use and accessible labels/states | 02-PRD.md §4 | Gap |
| NFR-PERF-001 | (no traceability row) | Performance targets defined through measured workload and agreed SLOs; do not invent targets | 02-PRD.md §4 | Gap |
| DISC-001 (legacy future) | DISC-001 | Windows discovery collector | 14 traceability (Future) | Future; canonical prefix TBD by PO if promoted |
| DISC-002 (legacy future) | DISC-002 | Candidate review before asset acceptance | 14 traceability (Future) | Future |
| MON-001 (legacy future) | MON-001 | Zabbix read-only integration | 14 traceability (Future) | Future |

## Status

- Canonical scheme: **APPROVED** (D-24, 2026-12-21).
- Mapping artifact: **CREATED**.
- Source document updates: **NOT DONE** (original 16 baseline docs unchanged).
- F-01 contradiction: **REMAINS OPEN** until mapping is applied through approved change control and source/traceability references are reconciled.
