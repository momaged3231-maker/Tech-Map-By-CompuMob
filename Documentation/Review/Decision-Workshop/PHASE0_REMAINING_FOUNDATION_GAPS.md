# Phase 0 Remaining Foundation Gaps (Focused Resolution)

**Date:** 2026-12-21
**Scope:** Focused evidence-based resolution for F-04, F-23, D-28. No source documents modified. No PO decisions invented.

## 1. F-04 — Document authority/status conflict

### Evidence (exact conflict)

| Source | Statement | Evidence |
|---|---|---|
| `Documentation/00-README.md` line 3 | "Status: Foundational baseline — proposed consolidated source of truth" | Header status claims baseline/proposed source-of-truth role |
| `Documentation/00-README.md` line 35 | "This is a complete initial specification baseline, not evidence that software has been implemented or tested..." | Claims completeness while acknowledging OPEN items |
| `Documentation/00-README.md` line 32 | "Where prior discussions contain different maturity levels, the pack separates Pilot/MVP from future roadmap rather than silently expanding the release scope." | Baseline intent |
| `Documentation/02-PRD.md` line 5 | "Status: Draft for consolidated approval" | PRD still draft/pending approval |
| `Documentation/12-ADR_REGISTER.md` OPEN DECISIONS | 12 open decisions listed | Material decisions unresolved |
| `Documentation/04-DATA_MODEL.md` §4 | Open schema decisions listed | Data model unresolved |
| Audit finding F-04 | "Documents claim to be a \"complete initial specification baseline\" ... while also marking many items OPEN and calling the PRD \"Status: Draft for consolidated approval\". Self-description conflicts with the OPEN markers." | `DOCUMENTATION_CONSISTENCY_AUDIT.md` |

### Why this matters
Agents/implementers cannot know whether a requirement is authoritative or draft. "Complete baseline" can be misread as approval to implement unresolved items.

### Recommended canonical authority hierarchy (recommendation only; no source-doc change)

1. **Explicit Product Owner decisions** (dated, recorded in `PRODUCT_OWNER_DECISION_REGISTER.md` / approved ADRs) — highest authority.
2. **Approved change-controlled source-document revisions** (after PO approval and change control).
3. **Current source pack (`00-README` through `15-GLOSSARY`) as draft baseline** — authoritative only where not contradicted by explicit PO decision and not marked OPEN.
4. **Review/consolidation artifacts** (`Documentation/Review/*`) — evidence and proposals, not product approval unless explicitly adopted by PO.
5. **Engineering specifications/proposals** — non-binding until PO review/approval where required.

**Recommended status wording (for future approved revision):** "Draft consolidated baseline pending Product Owner approval; contains OPEN decisions that block affected implementation." This is a recommendation, not an applied change.

**F-04 status:** UNRESOLVED (source docs unchanged).

## 2. F-23 — Missing tenant creation/provisioning requirement

### Evidence

| Source | Statement | Evidence |
|---|---|---|
| `08-UX_PRODUCT_FLOWS.md` Journey A | "Create tenant → configure profile → invite members → assign roles → create customer → create project → create site → build location hierarchy." | Flow assumes tenant creation exists |
| `12-ADR_REGISTER.md` OPEN DECISIONS | "Pricing, subscription/billing, quotas, and tenant lifecycle policy" OPEN | Lifecycle/provisioning policy was unresolved |
| `02-PRD.md` | No explicit tenant-creation/provisioning requirement ID/acceptance criteria | Missing requirement |
| Audit F-23 | "Journey A ... requires a tenant creation flow, but tenant lifecycle policy is OPEN (ADR) and no tenant creation requirement exists in the PRD." | GAP/dependency blocker |

### Reconciliation with approved D-15a

D-15a (APPROVED as a Pilot business policy, 2026-12-21) resolves the policy gap:
- During Pilot, Compu Mob Platform Operators alone provision tenants.
- Platform Operator assigns the initial Tenant Owner.
- Platform Operator controls suspend/reactivate/deactivate.
- No customer self-service tenant creation in Pilot.
- No permanent tenant purge in Pilot.

**Reconciliation:** Journey A step "Create tenant" is re-scoped for Pilot as "Platform Operator provisions tenant (D-15a)". It is **not** a Tenant Owner/Admin self-service action in Pilot. The remaining Journey A steps (configure profile, invite members, assign roles, create customer/project/site/location hierarchy) belong to in-tenant setup (D-28) after provisioning.

### Remaining requirement gap (still unresolved)

A formal PRD requirement/acceptance criteria for tenant provisioning is still missing from the baseline source docs (F-01/F-04 change-control constraint). Proposed requirement to be added by approved change control:

- `PRD-TEN-003` (proposed ID, not approved): Platform Operator can provision a tenant workspace in Pilot, assign initial Tenant Owner, and manage lifecycle states (suspend/reactivate/deactivate) with audit logging; customer self-service tenant creation is disabled in Pilot.

**F-23 status:** PARTIALLY ADDRESSED by D-15a policy approval; documentation/requirement formalization remains OPEN.

## 3. D-28 — First-tenant onboarding flow

### Proposed Pilot flow (evidence-based, constrained by D-15a/D-03)

| Step | Actor | Action | Decision/status dependency | Unresolved? |
|---|---|---|---|---|
| 1 | Platform Operator (Compu Mob) | Provision tenant workspace (name/profile minimum fields) | D-15a APPROVED (Pilot business policy) | Minimum profile fields OPEN |
| 2 | Platform Operator | Assign initial Tenant Owner (existing user identity or invited user) | D-15a APPROVED; D-02 auth provider conditional on F-29 | Identity/invitation mechanism OPEN |
| 3 | Platform Operator | Confirm tenant active for Pilot use | D-15a APPROVED | Activation checklist OPEN |
| 4 | Initial Tenant Owner (MFA mandatory per D-02) | Signs in, completes tenant profile/settings | D-02 APPROVED WITH CONDITION; D-03 APPROVED for reviewed permissions only | Session/recovery numeric policies OPEN |
| 5 | Tenant Owner | Invites Tenant Admin / IT Manager / Engineer / Technician / Viewer / Auditor as needed | D-03 APPROVED for reviewed permissions only | Invitation workflow details OPEN; unspecified permissions OPEN |
| 6 | Tenant Owner / Tenant Admin | Assign permitted roles | D-03 APPROVED; cannot bypass mandatory MFA; cannot promote self to Owner | Exact role-assignment UX/approval rules OPEN |
| 7 | Tenant Owner / Tenant Admin / IT Manager (per D-03) | Create customer, project, site, location hierarchy | D-03 APPROVED for reviewed permissions only; D-05/D-19/D-20 OPEN | D-05/D-19/D-20 block full implementation details |
| 8 | Tenant users | Begin operational workflows per role | D-03/D-15a approved boundaries | Later-phase decisions OPEN |

### Unresolved steps / permissions (must not be inferred)

- Minimum tenant profile fields required at provisioning.
- Whether Platform Operator can also create the first customer/project/site (default: no, unless PO approves).
- Invitation mechanism and expiry (D-02/D-26 related; numeric policies OPEN).
- Ownership transfer / sole-owner recovery / break-glass process.
- Exact "permitted roles" Tenant Admin may assign (D-03 states manage memberships and permitted roles; exact matrix beyond approved boundaries remains OPEN where unspecified).
- Whether IT Manager can invite/manage members (not explicitly granted by D-03; treat as OPEN/not granted).
- D-28 detailed UX flow and acceptance criteria.

### D-28 status

**OPEN / UNAPPROVED** (workflow detail). The actor boundary is constrained by approved D-15a and D-03.

## 4. Cross-gap notes

- D-02 is APPROVED WITH CONDITION; exact provider confirmation remains subject to F-29.
- D-03 is APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN.
- D-26 principles are APPROVED; engineering specification is PENDING PRODUCT OWNER REVIEW.
- No missing PO decision is inferred as approved.
