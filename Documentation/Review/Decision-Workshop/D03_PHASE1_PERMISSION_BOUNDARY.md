# D-03 Phase 1 Permission Boundary

**Date:** 2026-12-21 (P2/P3/P4 synchronization 2026-12-21)
**Status:** Boundary clarification only. D-03 = **APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN**. No permissions inferred.
**Source:** `PRODUCT_OWNER_DECISION_REGISTER.md` (D-03, P2, P3, P4), `ADR_PHASE0_APPROVED_DECISIONS.md`.

## 1. Default rule (binding for implementation planning)

**Default deny:** any permission not explicitly approved by the Product Owner is **UNSPECIFIED / DENIED BY DEFAULT** until a PO decision approves it. No role inherits a permission by implication.

## 2. Explicitly approved permissions

### Platform Operator (separate from tenant roles)
- Provision tenants in Pilot (D-15a).
- Assign initial Tenant Owner.
- Control tenant suspend/reactivate/deactivate (D-15a).
- Exceptional support access only when limited, authorized, and audited.
- No automatic standing access to tenant data (D-26 principle).
- Sole Owner Recovery only through the approved controlled process (P4).

### Tenant Owner
- All Tenant Admin permissions.
- Appoint/revoke Tenant Admin.
- Control Tenant Admin assignment/revocation (P2).
- Manage memberships/roles.
- View tenant data/reports/audit logs.
- Request tenant-wide export under policy.
- Manage tenant settings/offline policies.
- Transfer ownership to another eligible user through explicit confirmation and immutable audit recording.
- May restore (per approved cross-cutting rule).

### Tenant Admin
- Manage memberships.
- Assign/revoke **IT Manager, Engineer, Technician, Viewer, and Auditor only** (P2).
- Manage tenant settings and allowed offline/sharing settings.
- Manage tenant data/reports.
- Access permitted security/administrative audit logs.
- Archive/restore under policy.

### IT Manager
- Full operational management of tenant technology environment, including customers/projects/sites/location hierarchy/assets/interfaces/networks/connections/drawings/reports/work orders and review of technical staff.
- May archive/restore under policy.

### Engineer
- Manage technical records, interfaces, networks, IPs, connections, drawings linked to canonical records.
- Make Documented/Observed updates.
- Review/correct technician entries with audit history.
- Manage technical work orders.

### Technician
- Authorized field updates.
- Assigned work orders.

### Viewer
- Read-only ordinary operational records and reports.

### Auditor
- Read-only, including permitted audit-log access and audit-evidence export.
- No modifications or deletion.

## 3. Explicitly denied permissions

### Tenant Admin (explicitly cannot)
- Cannot create/delete tenants.
- Cannot assign/revoke Tenant Admin or Tenant Owner (P2).
- Cannot self-promote (P2).
- Cannot manage Platform Operators.
- Cannot cross tenant boundaries.
- Cannot modify/delete audit logs.
- Cannot bypass mandatory MFA.

### IT Manager (explicitly cannot)
- Cannot invite/revoke memberships or assign/change roles (P3).
- No tenant lifecycle.
- No Platform Operator management.
- No cross-tenant access.
- No Tenant Owner authority changes.
- No audit-log modification/deletion.

### Engineer (explicitly cannot)
- No user/role administration.
- No tenant lifecycle/settings.
- No permanent deletion.
- No organization-wide export.

### Technician (explicitly cannot)
- No administration.
- No archive/delete.
- No organization-wide export.

### Auditor (explicitly cannot)
- No modifications.
- No deletion.

### Viewer
- Read-only only (no modify/delete/admin/export beyond approved read-only reports access).

### Cross-cutting denials (all tenant roles)
- No tenant role may modify/delete audit logs.
- Mandatory MFA cannot be bypassed (Tenant Owner/Admin mandatory from Pilot per D-02).
- Permanent deletion/purge of assets and records is unavailable in Pilot; archive instead.
- No cross-tenant access.

## 4. Unspecified permissions (OPEN — default deny)

The following are **not explicitly approved** and must not be inferred:

| Area | Unspecified / OPEN permission question | Default until PO decides |
|---|---|---|
| Tenant Admin audit scope | Exact "permitted security/administrative audit logs" subset | Deny access outside explicitly approved subset once defined; minimum safe default = no audit export, limited audit view TBD. |
| Tenant Admin settings | Exact "allowed offline/sharing settings" scope | Deny settings not explicitly listed. |
| IT Manager exports | Can IT Manager perform organization-wide export? (full-tenant export is Owner-only; other export scope unspecified) | Deny full-tenant/organization-wide export; allow only report views already explicitly covered if PO clarifies. |
| Engineer export | Any export beyond ordinary report viewing? "No organization-wide export" explicit. | Deny organization-wide export; other export OPEN. |
| Technician scope | "Assigned work orders" only vs site-wide field updates; exact record scope. | Deny beyond assigned work orders and explicitly authorized field updates. |
| Viewer export | Can Viewer export reports? | Deny export. |
| Auditor business-record scope | All tenant business records read-only, or audit-focused records plus supporting evidence? | Deny broad business-record access beyond audit evidence/supporting records until clarified. |
| Auditor export scope | Audit-evidence export approved; formats/dataset scope unspecified. | Deny non-audit exports. |
| Ownership transfer eligibility/mechanics | Eligible transferee roles/conditions; confirmation mechanism; cooldown/safeguards for normal (non-recovery) ownership transfer. | Deny transfer workflow implementation until defined. |
| Restore scope | Which archived entities can be restored by which role (all vs subset)? | Deny restore outside archive policy once entity scope defined; keep role limit (Owner/Admin/IT Manager). |
| Archive scope | Which entities may be archived by IT Manager vs Admin vs Owner. | Deny ambiguous archive actions per entity until policy defined. |
| Full-tenant export dataset | Exact dataset/content of "full-tenant export" and confirmation mechanism. | Deny implementation until defined. |
| Platform Operator support access | Exact approval workflow, scope limits, duration, logging fields (D-26 open values). | Deny standing access; deny ordinary access without explicit Owner/Admin approval flow. |
| Tenant creation by non-operator | Any non-Platform-Operator tenant creation path. | Deny (D-15a). |
| Permanent delete/purge | Any role in Pilot. | Deny (D-15a/D-03). |

## 5. Ownership transfer / recovery boundaries

| Boundary | Approved | Unresolved (OPEN) | Default |
|---|---|---|---|
| Ownership transfer (normal) | Tenant Owner may transfer ownership to another eligible user through explicit confirmation and immutable audit recording. **(Approved permission.)** | Eligibility rules, transfer mechanics, safeguards. | May be explicitly deferred; do not implement transfer flow until mechanics approved. Deferral does not block Foundation. |
| Sole Owner Recovery (P4) | **APPROVED (controlled Platform Operator recovery process).** Steps: (1) formal request from an organization representative; (2) verify organization identity and requester authority; (3) documented internal review/approval; (4) assign replacement Tenant Owner; (5) full audit trail and notifications to relevant parties. No automatic ownership change merely because support was contacted. | Engineering workflow details before enabling the feature (request channel, evidence checklist, approver roles, SLA, notification templates, audit event payloads). | Feature may remain disabled until workflow details are defined; no automatic/self-service recovery. |
| Tenant Admin promotion to Owner | Explicitly denied for self-promotion. | Whether Owner can appoint Admin as new Owner via normal transfer only. | Transfer-only path if approved; no self-promotion. |
| Platform Operator tenant data access | No automatic standing access; exceptional support access limited/authorized/audited. | Approval workflow, scope, duration, break-glass details (D-26). | Deny by default. |

## 6. Decisions that genuinely block Phase 1 authorization implementation

No D-03 permission-boundary PO blocker remains open for Phase 1 foundation.

- **P2 RESOLVED:** Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, and Auditor only. Cannot assign/revoke Tenant Admin or Tenant Owner and cannot self-promote. Tenant Owner controls Tenant Admin assignments.
- **P3 RESOLVED:** IT Manager cannot invite/revoke memberships or assign/change roles.
- **P4 RESOLVED:** Sole Owner Recovery approved as controlled Platform Operator process (formal request, identity/authority verification, documented internal review/approval, replacement Owner assignment, full audit trail and notifications). No automatic ownership change merely because support was contacted. Engineering workflow details must be defined before enabling the feature.

**Ownership transfer (approved permission, not a Phase 1 blocker):** Tenant Owner permission to transfer ownership to an eligible user, with explicit confirmation and immutable audit recording, is **already approved** (do not reopen). Unresolved: eligibility rules, transfer mechanics, and sole-owner recovery interaction details. The feature may be explicitly deferred if mechanics are not ready; deferral does not block Foundation implementation.

**Not D-03 Phase 1 blockers (default deny / defer):** Normal ownership-transfer workflow mechanics (permission approved), Viewer export, Auditor broad business-record scope, full-tenant export dataset details, archive entity matrix details, IT Manager export beyond full-tenant denial, support-access feature details (D-26 policy; feature can remain disabled until decided), emergency-access details.

## 7. Safe Phase 1 implementation rule

Implement only explicitly approved permissions. Feature-flag or omit unspecified capabilities. Do not add "temporary" inferred permissions.
