# D-03 Phase 1 Permission Boundary

**Date:** 2026-12-21
**Status:** Boundary clarification only. D-03 = **APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN**. No permissions inferred.
**Source:** `PRODUCT_OWNER_DECISION_REGISTER.md` (D-03, 2026-12-21), `ADR_PHASE0_APPROVED_DECISIONS.md`.

## 1. Default rule (binding for implementation planning)

**Default deny:** any permission not explicitly approved by the Product Owner is **UNSPECIFIED / DENIED BY DEFAULT** until a PO decision approves it. No role inherits a permission by implication.

## 2. Explicitly approved permissions

### Platform Operator (separate from tenant roles)
- Provision tenants in Pilot (D-15a).
- Assign initial Tenant Owner.
- Control tenant suspend/reactivate/deactivate (D-15a).
- Exceptional support access only when limited, authorized, and audited.
- No automatic standing access to tenant data (D-26 principle).

### Tenant Owner
- All Tenant Admin permissions.
- Appoint/revoke Tenant Admin.
- Manage memberships/roles.
- View tenant data/reports/audit logs.
- Request tenant-wide export under policy.
- Manage tenant settings/offline policies.
- Transfer ownership to another eligible user through explicit confirmation and immutable audit recording.
- May restore (per approved cross-cutting rule).

### Tenant Admin
- Manage memberships and permitted roles.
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
- Cannot promote self to Owner.
- Cannot manage Platform Operators.
- Cannot cross tenant boundaries.
- Cannot modify/delete audit logs.
- Cannot bypass mandatory MFA.

### IT Manager (explicitly cannot)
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
| Tenant Admin role scope | Exact meaning of "permitted roles" Tenant Admin may manage/assign (all except Owner? can assign Admin?) | Deny except clearly permitted membership/role management; cannot promote self to Owner. |
| Tenant Admin audit scope | Exact "permitted security/administrative audit logs" subset | Deny access outside explicitly approved subset once defined; minimum safe default = no audit export, limited audit view TBD. |
| Tenant Admin settings | Exact "allowed offline/sharing settings" scope | Deny settings not explicitly listed. |
| IT Manager membership | Can IT Manager invite/manage memberships or only operational records? (not explicitly granted) | **Deny membership management.** |
| IT Manager exports | Can IT Manager perform organization-wide export? (full-tenant export is Owner-only; other export scope unspecified) | Deny full-tenant/organization-wide export; allow only report views already explicitly covered if PO clarifies. |
| Engineer export | Any export beyond ordinary report viewing? "No organization-wide export" explicit. | Deny organization-wide export; other export OPEN. |
| Technician scope | "Assigned work orders" only vs site-wide field updates; exact record scope. | Deny beyond assigned work orders and explicitly authorized field updates. |
| Viewer export | Can Viewer export reports? | Deny export. |
| Auditor business-record scope | All tenant business records read-only, or audit-focused records plus supporting evidence? | Deny broad business-record access beyond audit evidence/supporting records until clarified. |
| Auditor export scope | Audit-evidence export approved; formats/dataset scope unspecified. | Deny non-audit exports. |
| Ownership transfer | Eligible transferee roles/conditions; confirmation mechanism; cooldown/safeguards. | Deny transfer workflow implementation until defined. |
| Sole-owner recovery / break-glass | What happens when sole Owner unavailable? | Deny self-service recovery; require controlled Platform Operator process defined by PO. |
| Restore scope | Which archived entities can be restored by which role (all vs subset)? | Deny restore outside archive policy once entity scope defined; keep role limit (Owner/Admin/IT Manager). |
| Archive scope | Which entities may be archived by IT Manager vs Admin vs Owner. | Deny ambiguous archive actions per entity until policy defined. |
| Full-tenant export dataset | Exact dataset/content of "full-tenant export" and confirmation mechanism. | Deny implementation until defined. |
| Platform Operator support access | Exact approval workflow, scope limits, duration, logging fields (D-26 open values). | Deny standing access; deny ordinary access without explicit Owner/Admin approval flow. |
| Tenant creation by non-operator | Any non-Platform-Operator tenant creation path. | Deny (D-15a). |
| Permanent delete/purge | Any role in Pilot. | Deny (D-15a/D-03). |

## 5. Ownership transfer / recovery boundaries (unresolved)

| Boundary | Approved | Unresolved (OPEN) | Default |
|---|---|---|---|
| Ownership transfer | Tenant Owner may transfer ownership to another eligible user through explicit confirmation and immutable audit recording. | Eligible user criteria; confirmation UX/mechanism; whether Admin-only transferee; cooling-off; rollback. | Do not implement transfer flow until defined. |
| Sole-owner recovery | Not approved. | Who can recover if Owner is unavailable; evidence required; Platform Operator role; audit/notification. | No self-service recovery; escalate to PO-defined controlled process. |
| Tenant Admin promotion to Owner | Explicitly denied for self-promotion. | Whether Owner can appoint Admin as new Owner via transfer only. | Transfer-only path if approved; no self-promotion. |
| Platform Operator tenant data access | No automatic standing access; exceptional support access limited/authorized/audited. | Approval workflow, scope, duration, break-glass details (D-26). | Deny by default. |

## 6. Decisions that genuinely block Phase 1 authorization implementation

Only these block **Phase 1** authz implementation (minimum):

1. **Tenant Admin "permitted roles" scope** — needed to implement membership/role management safely (can Tenant Admin assign Admin/IT Manager/Engineer/etc., and can they revoke Admin?).
2. **IT Manager membership management (yes/no)** — needed to avoid accidental privilege grant.
3. **Ownership transfer minimum rule** — either explicitly defer transfer feature in Phase 1 with "not implemented" or define minimum eligible transferee + confirmation; current approval states it exists as capability but mechanism is undefined.
4. **Sole-owner protection/recovery rule** — needed to prevent tenant lockout and unsafe recovery.
5. **Support-access approval workflow minimum (D-26 A5/A6/A7)** — blocks Platform Operator support access implementation (can remain unimplemented in Phase 1 if feature not built, but then no support-access path may exist).

**Not Phase 1 blockers (can remain deferred with default deny):** Viewer export, Auditor broad business-record scope, full-tenant export dataset details (feature can be deferred), archive entity matrix details (archive/restore feature can be limited), IT Manager export detail beyond full-tenant denial, emergency-access numeric durations (if emergency feature not implemented).

## 7. Safe Phase 1 implementation rule

Implement only explicitly approved permissions. Feature-flag or omit unspecified capabilities. Do not add "temporary" inferred permissions.
