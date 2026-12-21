# Foundation Decisions (Phase 1 Blockers)

**Group:** A — Foundation Blocker (plus D-26 cross-reference: security-sensitive engineering spec required for Phase 1 gate)
**Status:** Proposals only. All approval fields are **OPEN / UNAPPROVED**.
**Date:** 21 December 2026

This file covers D-01, D-02, D-03, D-15 (provisioning slice) and the Phase 1 minimum handling of D-26. For D-21–D-25, D-27 see `ENGINEERING_RECOMMENDATIONS.md`. For B/D decisions see `LATER_PHASE_DECISIONS.md`.

---

## D-01 — Multi-tenant membership model

**Primary group:** A — Foundation Blocker. **Secondary impact:** Phase 6 offline account/tenant switching, session UX, audit actor context.

### 1. What exactly needs to be decided
Whether a single user identity may belong to multiple tenants in the first release (and therefore whether tenant switching is an MVP capability), or whether a user belongs to exactly one tenant in Pilot.

### 2. Why the decision matters
Tenant context is derived from a validated membership (03-ARCHITECTURE.md §4; 05-SECURITY_RBAC.md §3). PRD-TEN-002 makes multi-tenant membership conditional. This affects the data model (`tenant_memberships`), session claims/context selection, RLS policies, offline local partitioning (`07-OFFLINE_SYNC.md` §2/§9), and test cases.

### 3. Recommended option and rationale
**Recommend (for Pilot): single-tenant-user policy in first release; schema remains future-extensible for multi-tenant memberships.**

Rationale: minimizes Phase 1 complexity (no tenant-switch UX, simpler session context, smaller isolation test matrix) while preserving the `tenant_memberships` table pattern already described in the data model. Avoids blocking Foundation on cross-tenant user UX.

### 4. Alternatives and trade-offs
| Option | Pros | Cons |
|---|---|---|
| Single-tenant user (recommended Pilot policy) | Simpler auth/session/RLS; fewer offline edge cases; faster Pilot | Users who serve multiple customers need separate accounts |
| Multi-tenant user from day 1 | Flexible for Compu Mob operators/consultants | Requires tenant-switch UX, active-tenant selection rules, more isolation tests, more offline partitioning cases |
| Multi-tenant only for platform operator | Handles operator need | Introduces a special class early; privilege boundary risk |

### 5. Implications
- **Security:** either option must enforce tenant context from validated membership; never trust client-supplied tenant ID (05-SECURITY_RBAC.md §3).
- **Data model (Pilot policy vs. permanent constraint):** use `tenant_memberships` as an explicit entity (not a hard-coded single `tenant_id` on the user record). The **Pilot business rule** is "one active membership per user". The **permanent schema constraint** must NOT be `UNIQUE(user_id)` globally if that would block future multi-tenant support. Instead, enforce the Pilot rule as a reversible application/service policy and/or a temporary, explicitly documented constraint that can be relaxed without destructive data migration (engineering-owned mechanism; requires PO acknowledgement before introduction/removal). Permanent constraints that remain valid in both models: `UNIQUE(tenant_id, user_id)` on memberships, tenant-scoped FKs, and server-side membership validation.
- **UX:** if single-tenant, no switcher; if multi-tenant, persistent tenant context indicator required (08-UX §1).
- **Offline:** local namespace must include tenant+user (07-OFFLINE_SYNC.md §2). Multi-tenant increases account/tenant switch scenarios.
- **Operational:** support/invitation flows differ.

### 6. What can safely be deferred
Multi-tenant user support can be deferred past Pilot if the schema uses `tenant_memberships` rows and all queries are scoped by membership. The Pilot one-membership rule must remain a policy-level restriction, not a structural dead-end.

### 7. Explicit Product Owner approval required?
**Yes.** This is a product/security boundary decision.

**Status (2026-12-21): APPROVED.** Decision recorded in `PRODUCT_OWNER_DECISION_REGISTER.md` / `ADR_PHASE0_APPROVED_DECISIONS.md`. Any implementation must preserve future multi-tenant extensibility (no permanent global `UNIQUE(user_id)`).

---

## D-02 — Authentication provider, MFA, session lifetime, account recovery, device/session management

**Primary group:** A — Foundation Blocker. **Secondary impact:** all phases; offline re-auth (Phase 6); ops.

### 1. What exactly needs to be decided
Select the authentication mechanism/provider and define the baseline security policy for MFA, session lifetime, account recovery, and device/session management. (D-02 is a bundle; see decomposition below.)

### 2. Why the decision matters
PRD-AUTH-001 requires "the approved authentication method". Phase 1 gate requires auth/session lifecycle. 05-SECURITY_RBAC.md §2 requires server-enforced session validation/revocation and defines threats. 07-OFFLINE_SYNC.md requires re-auth without losing unsynced work.

### 3. Recommended option and rationale
**Recommend:** use a managed, maintained authentication provider that supports email/password (or SSO later), server-side session validation, MFA, and account recovery; do not build custom auth. 

**Recommended baseline policy (PO must approve) — no session lifetime values are set here:**
- Provider: managed auth (e.g., Supabase Auth / equivalent) consistent with the chosen stack — *provider choice is pending stack confirmation (F-29)*.
- MFA (policy split):
  - **Tenant Owner/Admin:** MFA strongly recommended for Pilot and required before production go-live unless PO explicitly accepts the residual risk in writing. Recovery codes required when MFA enabled.
  - **Ordinary users (IT Manager, Engineer, Technician, Viewer/Auditor):** MFA optional in Pilot; may be required later by policy. PO must explicitly accept residual risk of optional MFA for ordinary users during Pilot.
- Session lifetime/refresh/revocation: use short-lived access tokens and refresh tokens with server-side revocation capability; **exact numeric lifetimes/timeouts are UNDECIDED** and must not be invented. PO must approve policy values before production.
- Account recovery: provider-managed email recovery with verified email; admin-assisted recovery documented; recovery actions audited.
- Device/session management: user can view/revoke active sessions; logout clears local sensitive state and isolates/clears offline cache per approved policy (07-OFFLINE_SYNC.md §2).

Rationale: reduces security risk, supports server-side revocation, fits modular monolith.

### 4. Alternatives and trade-offs
| Option | Pros | Cons |
|---|---|---|
| Managed auth provider (recommended) | Mature security controls, MFA/recovery built-in | Vendor coupling; must verify tenant/RLS integration |
| Custom auth | Full control | High security risk; slow; not justified for Pilot |
| SSO-only (SAML/OIDC enterprise) | Enterprise fit | Blocks small Pilot tenants; higher setup cost |

### 5. Implications
- **Security:** server-side session validation; no secrets in localStorage/IndexedDB; CSRF/XSS/bruteforce/credential-stuffing controls per 05-SECURITY_RBAC.md §2.
- **Data model:** user identity source of truth; membership linked to authenticated user.
- **UX:** login, logout, expired-session, MFA enrollment/recovery flows.
- **Offline:** expired session must retain local unsynced work but block sync until re-auth (07-OFFLINE_SYNC.md §7/#9).
- **Operational:** secrets management, email delivery, session monitoring.

### 5a. Residual risks requiring explicit Product Owner acceptance (if optional MFA is chosen for Pilot)
- Higher account-takeover risk for Tenant Owner/Admin accounts if MFA is not enforced (privileged membership/role changes, tenant settings, exports, audit access).
- Higher account-takeover risk for ordinary users (data exposure/modification within granted permissions).
- Shared-device risk increases when MFA is optional and session/device controls are weak.
- Recovery-channel compromise (email) has higher impact without MFA.
- If PO accepts optional MFA for Pilot, acceptance must be explicit, time-bounded to Pilot, and revisited before production.

### 6. What can safely be deferred
SSO/SAML enterprise federation; mandatory MFA for all ordinary roles (can be phased only with explicit PO risk acceptance); advanced device trust. Not deferrable: provider choice, server-side session validation/revocation, recovery baseline, MFA policy decision (including explicit risk acceptance where optional).

### 7. Explicit Product Owner approval required?
**Yes.** Provider and security policies are PO-approved decisions.

**Status (2026-12-21): APPROVED with condition.** MFA mandatory from Pilot for Tenant Owner and Tenant Admin. Managed auth provider such as Supabase Auth approved directionally; exact provider selection remains subject to F-29 stack compatibility confirmation. Unspecified session/recovery numeric policies remain OPEN for engineering specification. Ordinary-user MFA remains OPEN. Sub-decision status:
- [x] Auth provider direction: managed auth provider such as Supabase Auth (APPROVED directionally; exact selection conditional on F-29)
- [x] MFA policy — Tenant Owner/Admin: mandatory from Pilot (APPROVED 2026-12-21)
- [ ] MFA policy — ordinary users: OPEN / UNAPPROVED
- [ ] Residual-risk acceptance for optional ordinary-user MFA (if any): OPEN / UNAPPROVED
- [ ] Session lifetime/refresh/revocation numeric policies: OPEN (engineering specification required; no numeric values invented)
- [ ] Account recovery: OPEN (engineering specification required)
- [ ] Device/session management: OPEN (engineering specification required)

---

## D-02 decomposition / overlap note (required accuracy check)

D-02 currently bundles provider selection and multiple policies. Recommended priority order:
1. **Provider/stack constraint** (must align with F-29 stack decision).
2. **Session lifetime & revocation policy** (Phase 1) — numeric values remain UNDECIDED; no values invented.
3. **Account recovery** (provider-dependent).
4. **MFA policy** (policy now; enforcement can be phased by role only with explicit PO risk acceptance; Tenant Owner/Admin handled separately from ordinary users).
5. **Device/session management** (must cover shared-device offline isolation before Phase 6).

This decomposition does **not** split D-02 into new IDs; it clarifies ordering inside the single decision.

---

## D-03 — Role-permission matrix and custom roles

**Primary group:** A — Foundation Blocker. **Secondary impact:** all protected resources, exports, audit visibility.
**Status (2026-12-21): APPROVED** — six-role model and explicit permission boundaries approved by Product Owner. See PRODUCT_OWNER_DECISION_REGISTER.md §D-03 and ADR_PHASE0_APPROVED_DECISIONS.md ADR-P0-003 for the authoritative approved record. Any permission not explicitly listed remains OPEN and must not be inferred. The matrix below is the pre-approval proposal; where it conflicts with the PO-approved boundaries, the PO-approved boundaries control.

### 1. What exactly needs to be decided
The exact permission matrix for baseline roles (Tenant Owner, Tenant Admin, IT Manager, Engineer, Technician, Viewer, Auditor) and whether custom roles are supported in MVP. Viewer and Auditor must be clarified as separate responsibilities (or explicitly merged by PO decision).

### 2. Why the decision matters
05-SECURITY_RBAC.md §4 states baseline roles are proposed and "final permissions must be approved in a permission matrix". PRD-RBAC-001 requires server-side authorization for every protected read/write. Without a matrix, "role labels are not behavior" (F-07).

### 3. Recommended option and rationale
**Recommend:** fixed role set for Pilot (no custom roles); approve an explicit resource/action matrix for MVP resources.

**Proposed minimum resource/action matrix (recommendation, NON-BINDING):**

| Resource / Action | Tenant Owner | Tenant Admin | IT Manager | Engineer | Technician | Viewer | Auditor |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Tenant profile/settings: read | Y | Y | Y | Y | Y | Y | Y |
| Tenant profile/settings: update | Y | Y | N | N | N | N | N |
| Membership/invitation: list/read | Y | Y | N | N | N | N | Y (audit purpose) |
| Membership/invitation: create/invite | Y | Y | N | N | N | N | N |
| Membership/invitation: revoke/cancel | Y | Y | N | N | N | N | N |
| Membership role assignment/change | Y | Y (delegated, cannot grant Owner unless PO approves) | N | N | N | N | N |
| Tenant lifecycle privileged actions (suspend/reactivate/deactivate) | Platform Operator only (not Tenant Owner) | N | N | N | N | N | N |
| Customers/projects/sites/locations: read | Y | Y | Y | Y | Y | Y | Y (read-only) |
| Customers/projects/sites/locations: create/update | Y | Y | Y | Y (limited, if approved) | N | N | N |
| Customers/projects/sites/locations: archive/restore | Y | Y | Y | N | N | N | N |
| Assets/interfaces/IPs: read | Y | Y | Y | Y | Y (assigned/site scope if approved) | Y | Y (read-only) |
| Assets/interfaces/IPs: create/update | Y | Y | Y | Y | Y (field updates only, if approved) | N | N |
| Assets/interfaces/IPs: archive/restore | Y | Y | Y | N | N | N | N |
| Networks/VLANs/connections: read | Y | Y | Y | Y | Y | Y | Y (read-only) |
| Networks/VLANs/connections: create/update | Y | Y | Y | Y | N | N | N |
| Networks/VLANs/connections: archive/restore | Y | Y | Y | N | N | N | N |
| Drawings/attachments: read/download | Y | Y | Y | Y | Y (assigned scope if approved) | Y | Y (read-only) |
| Drawings/attachments: upload/create/update metadata | Y | Y | Y | Y | Y (field uploads only, if approved) | N | N |
| Drawings/attachments: archive/delete-attachment/restore | Y | Y | Y | N | N | N | N |
| Work orders/maintenance: read | Y | Y | Y | Y | Y (assigned) | Y | Y (read-only) |
| Work orders/maintenance: create/update/assign | Y | Y | Y | Y | Y (status/notes on assigned only, if approved) | N | N |
| Work orders/maintenance: cancel/close/archive/restore | Y | Y | Y | N | N | N | N |
| Reports/exports: view on-screen | Y | Y | Y | Y | Y (limited) | Y | Y |
| Reports/exports: export/download | Y | Y | Y | Y (limited) | N | N | Y (explicitly permitted audit/compliance exports only) |
| Audit/activity log: read | Y | Y | Y (operational subset, if approved) | N | N | N | Y (full tenant audit scope) |
| Audit/activity log: export | Y | Y | N | N | N | N | Y (if approved) |
| Privileged/security actions (force session revoke, recovery assist, integration secrets) | Y / Platform Operator as defined | Y (limited, if approved) | N | N | N | N | N |

**PO-approved boundary overrides (2026-12-21, control over proposal where different):**
- Engineer: no organization-wide export (proposal R/E is narrowed by PO decision).
- IT Manager: reports/work-order/operational management as approved; no audit-log modification/deletion; no Tenant Owner authority changes.
- Tenant Admin: may manage permitted roles but cannot promote self to Owner; permitted security/administrative audit logs only as explicitly approved.
- Auditor: audit-evidence export permitted; no modifications or deletion.
- Full-tenant export: Tenant Owner only, explicitly confirmed and audited.
- Restore: Tenant Owner, Tenant Admin, and IT Manager.
- Permanent deletion/purge unavailable in Pilot.

**Viewer vs Auditor (proposed clarification):**
- **Viewer:** read-only access to approved business records (assets, sites, topology, work orders, reports) for operational awareness; no membership management, no audit export by default, no privileged actions.
- **Auditor:** read-only access for compliance/review, including audit/activity log access and audit export (if approved); no create/update/archive/restore/role-assignment privileges. Auditor is not a Tenant Admin.

**Coverage note:** archive/restore, exports, membership management, audit access, and privileged actions are explicitly listed above.

### 4. Alternatives and trade-offs
| Option | Pros | Cons |
|---|---|---|
| Fixed roles, no custom roles (recommended) | Simple, testable, clear audit | Less flexible for large tenants |
| Merge Viewer and Auditor | Fewer roles | Blurs compliance vs operational read-only needs |
| Custom roles in MVP | Flexible | Large scope increase; permission UI + evaluation engine + tests |

### 5. Implications
- **Security:** deny-by-default; check tenant membership + role + object scope on every server operation (05-SECURITY_RBAC.md §5). Prevent self-role escalation and Owner self-demotion lockout.
- **Data model:** role/permission model must be enforceable in DB and API (engineering-owned).
- **UX:** hide actions for convenience only; server enforces (08-UX §2).
- **Offline:** cached permissions must not be trusted for server acceptance; sync validates at server.
- **Operational:** role/membership/privileged actions audited (see D-26).

### 6. What can safely be deferred
Custom roles; field-level permissions; per-site scoping; external IdP group mapping.

### 7. Explicit Product Owner approval required?
**Yes.** The permission matrix is a product security decision.

**Unresolved permissions requiring PO decision (remain OPEN):**
- Can Tenant Admin assign/remove Tenant Owner, or only Owner?
- Does IT Manager get audit-log read access (operational subset) or none?
- Does Engineer/Technician have any archive/restore rights?
- Technician scope: assigned-only vs all site records.
- Can Auditor export audit logs and/or business reports by default?
- Which privileged actions are Tenant Owner vs Platform Operator vs Tenant Admin?
- Are "limited" report/export scopes defined by role or by explicit permission flags?

**Status (2026-12-21): APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN.** Recorded in `PRODUCT_OWNER_DECISION_REGISTER.md`. Any permission not explicitly listed remains OPEN and must not be inferred.

---

## D-15 — Pricing / subscription / billing / quotas / tenant lifecycle policy

**Primary group:** A — Foundation Blocker (provisioning/lifecycle slice only). **Secondary impact:** B for full onboarding UX (D-28); D for commercial billing.

### 1. What exactly needs to be decided
Split into two sub-decisions:
- **D-15a (A, minimum):** Tenant provisioning and lifecycle for Pilot — who can create a tenant, required tenant profile fields, activation/suspension/reactivation/deactivation states, and whether Pilot uses operator-controlled provisioning.
- **D-15b (D, deferrable):** Pricing, subscription/billing, quotas, and commercial packaging.

### 2. Why the decision matters
Journey A requires tenant creation (08-UX Journey A). Roadmap Phase 1 includes "tenant lifecycle". ADR OPEN DECISIONS lists pricing/subscription/billing/quotas/tenant lifecycle as OPEN. F-23 (GAP) blocks Journey A until tenant lifecycle is defined.

### 3. Recommended option and rationale
**Recommend D-15a:** minimal **operator-controlled Pilot provisioning flow**. No self-serve signup, no billing, no quotas in Pilot.
**Recommend D-15b:** defer pricing/billing/quotas until commercial launch planning.

Rationale: unblocks Foundation and Journey A with smallest security/commercial surface; preserves tenant isolation; avoids inventing commercial policy.

### 4. Alternatives and trade-offs
| Option | Pros | Cons |
|---|---|---|
| Operator-controlled provisioning (recommended) | Fast, controlled, low abuse risk | Manual onboarding |
| Self-serve signup + trial | Scales later | Requires abuse prevention, billing hooks, quota model |
| Self-serve signup + billing now | Commercially ready | Large scope increase; blocks Pilot |

### 5. Implications

#### 5a. Platform Operator boundary (separate from Tenant Owner/Admin)
- **Platform Operator (Compu Mob):** operates the TechMap service; may perform platform-level tenant provisioning/lifecycle actions only under an explicitly authorized platform-admin role/process. This is **not** a Tenant Owner/Admin and must not grant implicit access to tenant business content by default (05-SECURITY_RBAC.md §4).
- **Tenant Owner/Admin:** manages users/members/settings inside an already-provisioned tenant; cannot create tenants, cannot reactivate a platform-suspended tenant unless PO explicitly grants such a privileged path, cannot bypass platform controls.
- **Boundary rule:** tenant-internal RBAC (D-03) does not apply to platform-operator actions; platform actions require separate authorization, audit, and least-privilege controls.

#### 5b. Proposed Pilot lifecycle (recommendation, NON-BINDING)
| Operation | Actor | Description | Reversible? | Safeguards |
|---|---|---|---|---|
| Tenant creation | Platform Operator | Create tenant record/profile; set initial status (`active` or `pending_activation` per PO choice) | Reversible before data onboarding (deactivate) | Audited; required minimum profile fields; duplicate-name check policy TBD |
| Initial Tenant Owner assignment | Platform Operator (initial) | Assign first Tenant Owner membership/invitation for the tenant | Reversible (replace/reassign) | Audited; verified contact; at least one Owner rule (or explicit break-glass process) TBD |
| Tenant Owner membership changes after setup | Tenant Owner/Admin per D-03 | Invite/manage tenant members | Reversible | Audited; no self-escalation |
| Suspension | Platform Operator | Temporarily block tenant access/sync for security, billing hold (future), or admin request | **Yes (reversible)** | Audited; reason required; blocks login/sync/API; preserves data; notify tenant contacts (process TBD) |
| Reactivation | Platform Operator | Restore suspended tenant to active | **Yes (reverses suspension)** | Audited; explicit confirmation; review reason; revalidate Owner/admin access |
| Deactivation | Platform Operator only | Disable tenant for offboarding/end-of-contract; no normal access | **Partially reversible only by controlled Platform Operator reactivation path (if PO approves)** | Audited; explicit confirmation; reason required; data retention/export policy required before execution; blocks sync/auth/API; no data destruction |
| Tenant deletion/purge | Not in Pilot | Permanent removal of tenant data | **Irreversible** | Requires separate PO approval, legal/retention check, backup/restore impact review, and controlled runbook; NOT available as normal Pilot operation |

**D-28 reconciliation (onboarding responsibilities):** D-15a covers platform provisioning (tenant creation + initial Owner assignment). D-28 covers the subsequent in-tenant setup steps performed by Tenant Owner/Admin (profile completion, invite members, create customer/project/site). These are sequential, different-actor responsibilities.

### 6. What can safely be deferred
Pricing, plans, payment processor, invoices, quotas/limits enforcement (beyond technical safety limits), self-serve signup, tenant self-deletion/purge workflow, automated billing-state-driven suspension.

### 7. Explicit Product Owner approval required?
**Yes** for D-15a (provisioning model, actor boundary, lifecycle states, reversible/safeguarded operations). **Yes later** for D-15b.

**Status (2026-12-21): D-15a APPROVED as a Pilot business policy. D-15b DEFERRED.**
- [x] D-15a Pilot provisioning model: Compu Mob Platform Operators alone provision tenants in Pilot (APPROVED 2026-12-21)
- [x] D-15a Platform Operator vs Tenant Owner/Admin boundary: approved as recorded (APPROVED 2026-12-21)
- [x] D-15a Tenant lifecycle operations: Platform Operator controls suspend/reactivate/deactivate (APPROVED 2026-12-21)
- [x] D-15a Safeguards: no customer self-service tenant creation in Pilot; no permanent tenant purge in Pilot (APPROVED 2026-12-21)
- [x] D-15b Commercial billing/pricing/quotas: DEFERRED (2026-12-21)

---

## D-26 (Phase 1 minimum cross-reference) — Audit scope for authentication/session events

**Primary group:** C (Engineering Specification) but **security-sensitive; PO approval required**. Included here because Phase 1 gate requires audit.

See full proposal in `ENGINEERING_RECOMMENDATIONS.md` §D-26. Minimum required decision before Phase 1: approve the auth/session event catalog, unauthenticated-event attribution rule, login-failure aggregation/thresholding approach (no credentials/tokens; numeric thresholds UNDECIDED), and privacy-sensitive field/retention decisions marked OPEN. Audit visibility must remain consistent with D-03 role matrix (Viewer vs Auditor).
