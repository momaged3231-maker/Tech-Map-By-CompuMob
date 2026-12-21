# Decision Workshop Overview

**Product:** TechMap by Compu Mob
**Purpose:** Prioritized, actionable decision plan to close Phase 0 and begin Phase 1 (Foundation) without unnecessarily blocking later phases.
**Status:** Phase 0 consolidation updated (2026-12-21). Some decisions are now explicitly APPROVED/ACKNOWLEDGED/DEFERRED; remaining items stay OPEN/UNAPPROVED. D-26 P6 disposition: ACCEPTED WITH REQUIRED CORRECTIONS (corrections applied in `93af939`) as constrained Foundation/Phase 1 security baseline; remaining open/conditional items remain OPEN. **Phase 0 is not closed.**
**Date:** 2026-12-21 (consolidation)
**Inputs reconciled:** `Documentation/00-README.md` through `15-GLOSSARY.md`; `Documentation/Review/INITIAL_ONBOARDING_REPORT.md`; `DOCUMENTATION_CONSISTENCY_AUDIT.md` (F-01…F-34); `OPEN_DECISIONS_REGISTER.md` (D-01…D-28); `MVP_IMPLEMENTATION_READINESS.md`; `PRODUCT_OWNER_DECISION_REGISTER.md`; `ADR_PHASE0_APPROVED_DECISIONS.md`.

## 2026-12-21 consolidation status (explicit)

**Repo strategy (F-29) — RESOLVED (PO decision):** Existing repository `Tech-Map-By-CompuMob` is the single Monorepo for both Documentation and application (Private). Separate application repository NOT REQUIRED. Stack/provider selection, app directory structure, CI/dev/test environments, and tenant-isolation implementation/evidence remain PENDING. Do not re-open repo-strategy question.


| ID | Status | Notes |
|---|---|---|
| D-01 | APPROVED | Pilot one-Tenant-per-user policy; future multi-tenant extensibility required; `tenant_memberships`; `UNIQUE(tenant_id,user_id)`; no permanent global `UNIQUE(user_id)`. |
| D-02 | APPROVED WITH CONDITION | MFA mandatory from Pilot for Tenant Owner and Tenant Admin; managed auth provider such as Supabase Auth; exact provider selection subject to F-29 stack compatibility confirmation; unspecified session/recovery numeric policies remain OPEN for engineering specification. |
| D-03 | APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN | Six-role model and explicit permission boundaries recorded in `PRODUCT_OWNER_DECISION_REGISTER.md`; unlisted permissions remain OPEN. |
| D-15a | APPROVED as a Pilot business policy | Compu Mob Platform Operators alone provision tenants in Pilot; assign initial Tenant Owner; control suspend/reactivate/deactivate; no customer self-service; no permanent tenant purge. |
| D-15b | DEFERRED | Billing/subscriptions/quotas deferred. |
| D-22 | ACKNOWLEDGED | No public API promise in MVP; internal transport/implementation engineering-owned; clear internal contracts/server-side validation required; future public API separate decision. |
| D-24 | APPROVED. F-01 mapping application is a separate unresolved documentation issue. | Canonical `PRD-<AREA>-<NNN>`; stable IDs; maintain legacy-to-canonical mapping. |
| D-26 | Principles APPROVED; P6 ACCEPTED WITH REQUIRED CORRECTIONS (applied in `93af939`) — constrained Foundation/Phase 1 security baseline | P5 resolved (raw+salted hash with safeguards). P6 accepted with required corrections. Open/conditional items remain (see D26 spec/package). Not blanket approval of all optional features/unresolved Production values. |
| D-04–D-14, D-16–D-21, D-23, D-25, D-27, D-28 | OPEN / UNAPPROVED | Except D-15b deferred. |

---

## 1. How to use this package

- **Product Owner decides:** product behavior, scope, policy, commercial boundaries, and any recommendation marked "Requires explicit Product Owner approval".
- **Engineering proposes:** schema constraints, DTOs, API internals, test architecture, migration mechanics, and implementation patterns — presented here as recommendations, not as product decisions.
- **Rule:** no recommendation is approved by being written here. Per `00-README.md` authority rules and `13-AGENT_PLAYBOOK.md`, unresolved decisions remain OPEN until explicitly approved.

Files in this folder:

| File | Purpose |
|---|---|
| `DECISION_WORKSHOP_OVERVIEW.md` | This file. Groups, sequence, dependencies, minimum Phase 1 decisions. |
| `FOUNDATION_DECISIONS.md` | Detailed proposals for Phase 1 blockers (Group A). |
| `LATER_PHASE_DECISIONS.md` | Decisions for Phases 2–7 (Group B) and deferrable items (Group D). |
| `ENGINEERING_RECOMMENDATIONS.md` | Engineering-owned recommendations (Group C) and technical proposals referenced by A/B. |
| `PHASE0_EXIT_CRITERIA.md` | Exact conditions for closing Phase 0 and starting Phase 1. |

---

## 2. Group classification (all D-01…D-28)

Primary group assigned to each decision. Dependencies and secondary impacts are preserved.

| ID | Decision (short) | Primary group | Secondary impact | Depends on | Blocks phase |
|---|---|---|---|---|---|
| D-01 | Multi-tenant membership model (single vs multi-tenant user) | **A — Foundation Blocker** | Offline account/tenant switching scope (Phase 6) | — | Phase 1, 6 |
| D-02 | Auth provider, MFA, session lifetime, account recovery, device/session management | **A — Foundation Blocker** | Offline re-auth UX; ops/security policy | D-01 (tenant context shape) | Phase 1 (all later phases) |
| D-03 | Role-permission matrix and custom roles | **A — Foundation Blocker** | Every protected read/write; UI visibility rules | D-01 | Phase 1 |
| D-04 | Asset tag numbering/scope/concurrency/deleted-tag reuse | **B — Early Product Decision** | Data model unique constraint; import/merge behavior | D-01 (tenant scope) | Phase 3 |
| D-05 | Site/location hierarchy & supported location types | **B — Early Product Decision** | Data model, validation, UX tree | D-01 | Phase 2 |
| D-06 | Network/IP/VLAN schema details & IPv6 normalization rules | **B — Early Product Decision** | Asset/network data model & validation | D-01 | Phase 3/4 |
| D-07 | IP assignment temporal history in MVP? | **B — Early Product Decision** | Schema complexity, audit/history UX | D-06 | Phase 3/4 |
| D-08 | Connection endpoint model (patch panel, wall outlet, switch port, wireless) | **B — Early Product Decision** | Network model, diagram UX | D-06 | Phase 4 |
| D-09 | Soft-delete/archive policy by entity | **B — Early Product Decision** | Referential integrity, restore UX, audit | D-01 | Phases 2–5 |
| D-10 | Diagram editor library & supported file formats/size limits | **B — Early Product Decision** | Storage limits, security scanning, UX | D-01 | Phase 5 |
| D-11 | Work-order states, assignment model, closeout rules | **B — Early Product Decision** | Operations schema, notifications (future), UX | D-03 (roles) | Phase 5 |
| D-12 | Offline dataset preparation & retention policy on shared devices | **B — Early Product Decision** | Offline security, storage quota, logout behavior | D-01, D-02 | Phase 6 |
| D-13 | Report templates and export formats | **B — Early Product Decision** | Scope of PRD-RPT-001/002; export security | D-03 | Phase 5/7 |
| D-14 | Hosting region, backup RPO/RTO, production SLOs | **D — Deferrable / Future Scope** (for foundation start) | Production launch, ops, compliance; must be decided before Phase 7 | D-02 (provider/hosting) | Phase 7 (not Phase 1) |
| D-15 | Pricing/subscription/billing/quotas/tenant lifecycle policy | **A — Foundation Blocker** (provisioning/lifecycle slice only) | Billing/quotas/subscription are deferrable (D sub-scope). Minimal operator-controlled Pilot provisioning must be defined to unblock Phase 1 tenant lifecycle. | D-01, D-02 | Phase 1 (provisioning); Phase 7/commercial (billing) |
| D-16 | Are `comments` / `activity_events` modeled beyond audit events? | **B — Early Product Decision** | Schema scope, UX, audit semantics | D-01 | Phases 2–5 (can default to audit-only for MVP) |
| D-17 | Schema for "extensible technical attributes" on assets | **B — Early Product Decision** | Asset data model, search/filter, validation | D-04 | Phase 3 |
| D-18 | Which workflows are offline-approved | **B — Early Product Decision** | Offline scope, conflict surface, testing | D-01, D-12 | Phase 6 |
| D-19 | "Where required" obligation for site/location hierarchy | **B — Early Product Decision** | Data integrity, UX | D-05 | Phase 2 |
| D-20 | Project–site relationship rules and constraint design | **B — Early Product Decision** | Data integrity / same-customer invariant | D-05 | Phase 2 |
| D-21 | Search contract (endpoint, parameters, result contract) | **C — Engineering Specification** | API consistency, performance, security (allowlists) | D-22 | Phase 1+ (per module) |
| D-22 | API transport and exact DTO schemas; versioning/compatibility policy | **C — Engineering Specification** | All API work; contract governance | D-02 (auth context transport) | Phase 1 |
| D-23 | Per-requirement acceptance criteria template | **C — Engineering Specification** | Testability, traceability | D-24 | Phase 0 exit / Phase 1 |
| D-24 | Canonical requirement ID scheme and traceability mapping | **C — Engineering Specification** (governance; requires PO acknowledgement) | Traceability, evidence, auditability of delivery | — | Phase 0 exit |
| D-25 | Canonical terminology glossary | **C — Engineering Specification** (requires PO acknowledgement) | Schema naming, UI copy, contract naming | — | Phase 1 |
| D-26 | Audit scope for authentication/session events | **C — Engineering Specification** (security-sensitive; requires PO approval) | Audit completeness, privacy/logging | D-02 | Phase 1 |
| D-27 | Conflict resolution rules (merge semantics, thresholds, workflow) | **C — Engineering Specification** (product-visible behavior requires PO approval) | Offline sync correctness, UX | D-18 | Phase 6 |
| D-28 | First-tenant setup flow (tenant creation, profile configuration) | **B — Early Product Decision** | Onboarding UX; depends on provisioning model | D-15, D-01, D-03 | Phase 1/2 boundary |

**Counts by primary group:**

| Group | Count | Decisions |
|---|---:|---|
| **A — Foundation Blocker** | 4 | D-01, D-02, D-03, D-15 |
| **B — Early Product Decision** | 16 | D-04, D-05, D-06, D-07, D-08, D-09, D-10, D-11, D-12, D-13, D-16, D-17, D-18, D-19, D-20, D-28 |
| **C — Engineering Specification** | 7 | D-21, D-22, D-23, D-24, D-25, D-26, D-27 |
| **D — Deferrable / Future Scope** | 1 | D-14 |

*Note: D-15 is counted once (Group A) but contains an explicitly deferrable sub-scope (billing/subscription/quotas/pricing) — see §4 and `FOUNDATION_DECISIONS.md`.*

---

## 3. Recommended decision sequence

### Wave 0 — Governance clarifications (can be done in parallel; no code)

1. **D-24** (ID scheme) — resolve F-01 contradiction so all subsequent decisions reference stable IDs.
2. **D-25** (terminology) — resolve F-30 to avoid schema/name drift.
3. Acknowledge the existing contradictions explicitly (see §6): baseline-status (F-04) and reporting-scope (F-13). Do not silently resolve.

### Wave 1 — Minimum Phase 1 unblock (Foundation Blockers)

4. **D-01** Membership model.
5. **D-15 (provisioning slice only)** Tenant provisioning/lifecycle for Pilot (operator-controlled) + explicit deferral of billing/quotas. Distinguish from commercial billing.
6. **D-02** Auth provider + session/MFA/account-recovery/device-session policy (see overlap note below).
7. **D-03** Role-permission matrix.
8. **D-26** Audit scope for auth/session events (engineering recommendation, PO approval required because it is security-sensitive).

### Wave 2 — Engineering specs (can proceed once Wave 1 is decided)

9. **D-22** API contract boundary/conventions (engineering-owned; PO acknowledgement only for no-public-API-promise boundary; internal transport preference is not a PO blocker).
10. **D-23** Acceptance-criteria template + test registry convention.
11. **D-21** Search contract pattern (engineering-owned).

### Wave 3 — Phase 2/3 enablers (decide before Phase 2 build)

12. D-05, D-19, D-20 (location hierarchy + project-site rules) — Phase 2.
13. D-16 (comments/activity events) — Phase 2.
14. D-04, D-17 (asset tag + extensible attributes) — Phase 3.
15. D-06, D-07 (IP/VLAN model + temporal history) — Phase 3/4.

### Wave 4 — Phase 4/5/6 enablers

16. D-08 (connection endpoint model) — Phase 4.
17. D-09 (soft-delete/archive policy) — Phase 2–5 (decide before first destructive/archive behavior is implemented; can start with a conservative default).
18. D-10 (diagram editor/formats/limits) — Phase 5.
19. D-11 (work-order states/assignment/closeout) — Phase 5.
20. D-13 (report templates/formats) — Phase 5/7 (must resolve F-13 contradiction).
21. D-18, D-12, D-27 (offline workflow scope, dataset/retention, conflict rules) — Phase 6.
22. D-28 (first-tenant setup flow) — before Phase 2 UX is finalized.

### Wave 5 — Production/Commercial (deferrable)

23. D-14 (hosting region, RPO/RTO, SLOs) — before Phase 7/production.
24. D-15 billing/subscription/quotas sub-scope — commercial decision, not required for Pilot foundation.

---

## 4. Minimum decisions required to begin Phase 1

Phase 1 may begin **only** when the following are explicitly approved/acknowledged and remaining Phase 0 exit criteria are satisfied (see `PHASE0_EXIT_CRITERIA.md`):

| Minimum decision | Why minimum | 2026-12-21 status | Remaining gap |
|---|---|---|---|
| D-01 Membership model | Tenant context, RLS, isolation tests, session model | APPROVED | None for decision; implementation still not started |
| D-15a provisioning slice: operator-controlled Pilot tenant provisioning + tenant lifecycle states for Pilot; billing/quotas explicitly deferred | Tenant creation/lifecycle is needed for Phase 1/Journey A; commercial billing is not | APPROVED (Pilot policy) / D-15b DEFERRED | D-28 onboarding details remain OPEN |
| D-02 Auth provider + baseline auth policy | PRD-AUTH-001; Phase 1 gate requires auth/session lifecycle | APPROVED with condition | Exact provider selection conditional on F-29; session/recovery numeric policies OPEN; ordinary-user MFA OPEN |
| D-03 Role-permission matrix | Server-side authorization cannot be implemented from role labels alone | APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN | Unlisted permissions remain OPEN (must not be inferred) |
| D-26 Auth/session audit event scope | Security-sensitive audit completeness; Phase 1 gate includes audit | APPROVED principles / P6 ACCEPTED WITH REQUIRED CORRECTIONS (applied `93af939`) | Baseline accepted; numeric retention/thresholds/notification values and other listed items remain OPEN/conditional |
| D-24 Requirement ID scheme | F-01 contradiction blocks traceability evidence | APPROVED. F-01 mapping application is a separate unresolved documentation issue. | Mapping artifact created; source baseline docs unchanged. |
| D-22 API contract boundary | Phase 1 needs a contract shape | ACKNOWLEDGED | Internal contract artifacts not yet created; no public API promise |

**Minimum count:** 7 decision items. All 7 have an explicit PO decision/acknowledgement as of 2026-12-21, but several have conditioned/open remainder; Phase 0 exit criteria are still not fully satisfied.

## 5. D-02 overlap / priority ordering note (accuracy check)

D-02 bundles several concerns that have different owners and urgency:

| D-02 sub-item | Owner | Priority | Notes |
|---|---|---|---|
| Authentication provider selection | Product Owner + Engineering (operational fit) | Phase 1 blocker | Determines SDK, session model, tenant membership integration. Must be decided before Phase 1. |
| MFA policy | Product Owner (security policy) | Phase 1 policy decision; enforcement can be phased | Decide policy now (required/optional/role-based/off). Enforcement timing can be phased if risk accepted — **PO approval required**. |
| Session lifetime / refresh / revocation | Engineering proposal, PO approves policy | Phase 1 | Must be defined before production; propose defaults in `FOUNDATION_DECISIONS.md`. |
| Account recovery | Product Owner policy + provider capability | Phase 1 | Depends on provider. |
| Device/session management | Engineering proposal, PO approves | Phase 1 | "Logout/account switch clears or cryptographically isolates local data" is already required (07-OFFLINE_SYNC.md); device/session inventory is a policy decision. |

**Priority ordering:** decide provider first (or decide constraints that select provider), then derive session/MFA/recovery/device policy within provider capabilities. Do not treat D-02 as a single atomic choice without this decomposition.

---

## 6. Contradictions / GAPs that must remain visible (no silent resolution)

| Finding | Status | Handling in this workshop |
|---|---|---|
| F-01 (requirement ID scheme conflict) | CONTRADICTION | D-24 proposes resolution; **not approved**. Until approved, both schemes remain in use and traceability is unreliable. |
| F-04 (baseline-status / draft-status conflict) | CONTRADICTION | Not resolved. This package records the conflict; PO must confirm pack status/authority. |
| F-13 (reports in MVP vs templates/formats OPEN) | CONTRADICTION | D-13 proposes resolution; **not approved**. MVP report scope remains ambiguous until PO decides. |
| F-23 (Journey A requires tenant creation but lifecycle undefined) | GAP (dependency blocker) | Addressed by D-15 provisioning slice + D-28; remains a blocker until decided. |
| F-29 (technology baseline unverifiable; no repo) | GAP (dependency blocker) | Addressed in `ENGINEERING_RECOMMENDATIONS.md` and Phase 0 exit criteria; remains a blocker for actual implementation start. |

These are **not** resolved by this document.

---

## 7. Recommended order of approval (summary)

1. D-24 (ID scheme) + D-25 (terminology) — governance hygiene.
2. D-01 (membership) — foundational.
3. D-15 provisioning slice (operator-controlled Pilot) — unblocks tenant lifecycle.
4. D-02 (auth provider/policy) — unblocks auth.
5. D-03 (role-permission matrix) — unblocks authorization.
6. D-26 (auth audit scope) — unblocks Phase 1 audit gate.
7. D-22/D-23/D-21 acknowledgements — engineering specs.
8. Phase 2+ decisions in waves 3–5 as scheduled.

Stop condition: if D-01, D-02, D-03, or D-15 provisioning slice cannot be approved, Phase 1 must not start.
