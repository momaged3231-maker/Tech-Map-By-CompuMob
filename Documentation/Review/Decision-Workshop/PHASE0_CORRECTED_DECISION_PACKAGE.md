# Phase 0 Corrected Decision Package

**Date:** 2026-12-21
**Role:** Product Architect / Lead Engineer
**Status:** Corrected decision-preparation package (documentation/read-only only). No approvals invented.

## 1. Confirmed decisions — no repeated approval requests

| Item | Status | Notes (do not reopen) |
|---|---|---|
| D-01 Multi-tenant membership | **APPROVED** | Pilot: one Tenant per user (policy). Architecture must support future multi-tenant memberships. Use `tenant_memberships`; `UNIQUE(tenant_id, user_id)`; no permanent global `UNIQUE(user_id)`. |
| D-02 Auth/MFA direction | **APPROVED WITH CONDITION** | MFA mandatory from Pilot for Tenant Owner and Tenant Admin. Managed auth provider such as Supabase Auth. Exact provider confirmation remains subject to F-29/stack compatibility. |
| D-03 RBAC reviewed permissions | **APPROVED for explicitly reviewed permissions only** | Six roles + Platform Operator boundary as recorded. Unspecified permissions remain OPEN and default-deny. |
| D-15a Tenant provisioning/lifecycle | **APPROVED as a Pilot business policy** | Compu Mob Platform Operators alone provision tenants in Pilot; assign initial Tenant Owner; control suspend/reactivate/deactivate; no customer self-service; no permanent tenant purge. |
| D-15b Billing/subscriptions/quotas | **DEFERRED** | Not a Phase 1 decision. |
| D-22 API boundary | **ACKNOWLEDGED** | No public API promise in MVP. Internal transport/implementation engineering-owned. Future public API separate decision. |
| D-24 Requirement IDs | **APPROVED** | `PRD-<AREA>-<NNN>` canonical; IDs stable; maintain legacy-to-canonical mapping. F-01 mapping application is separate unresolved documentation issue. |
| D-26 principles | **Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW** | No secrets logged; separate failed-login events + windowed aggregation; append-only audit; no tenant-role modify/delete; no automatic Platform Operator standing access; ordinary/emergency support-access principles approved. |
| F-29 Repository strategy | **RESOLVED — Monorepo** | Existing repo `Tech-Map-By-CompuMob` contains both Documentation and application. Single project repo. Private. Separate application repository NOT REQUIRED. |

## 2. Remaining Product Owner decisions required before Phase 1

Only genuine blockers/required policy decisions:

| # | Decision | Why required before Phase 1 | Evidence |
|---|---|---|---|
| P1 | **Stack/provider confirmation** (D-02 condition/F-29): approve recommended stack or alternative; confirm Supabase Auth satisfies mandatory MFA for Tenant Owner/Admin in Pilot (configuration + test evidence required; capability is not proof) | Needed to start scaffold/auth implementation safely | `TECH_STACK_RECOMMENDATION.md`, D-02 record |
| P2 | **D-03 Tenant Admin permitted-role assignment scope** | Needed for membership/role admin authz | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P3 | **D-03 IT Manager membership-management permission (yes/no)** | Needed to avoid accidental privilege grant | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P4 | **D-03 Ownership transfer: minimum rule or explicit deferral** | Capability concept approved, mechanism unresolved; deferral avoids unsafe partial implementation | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P5 | **D-03 Sole-owner recovery: minimum controlled recovery rule or explicit deferral** | Prevents tenant lockout/unsafe recovery | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P6 | **D26-A1 Unauthenticated identifier mode** (raw / salted hashed-only / both) | Material privacy/security policy for audit schema | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |
| P7 | **D26-A2 IP/User-Agent storage mode** (raw / masked-truncated / hashed / do not store) — or explicit "do not store" until decided | Material privacy/security policy before enabling collection | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |
| P8 | **D-26 spec review disposition**: accept with decisions or request changes | D-26 engineering spec is PENDING PO REVIEW | `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md` |
| P9 | **Support-access feature decision (only if enabled):** approver, expiry/max, emergency allow/defer + eligibility/approver; or explicitly defer feature | Access policy materially affects security. If deferred, feature remains disabled (default deny) and does not block Phase 1 | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |
| P10 | **Audit export feature decision (only if enabled):** scope/who/formats; or explicitly defer | Privacy/access policy; linked to D-03/D-13 | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |

## 3. Engineering decisions that do not require Product Owner approval

| Item | Constraint |
|---|---|
| App directory structure proposal (Monorepo) | Engineering proposal + PO approval of proposal artifact; not a product-policy decision. No dirs created now. |
| CI/dev/test environment setup | Must support isolated envs, no production data, RLS/auth tests. |
| Tenant isolation implementation details | Must satisfy D-01, D-03, 05-SECURITY_RBAC.md, RLS + server-side enforcement. |
| D-26 implementation details (B): no tenant guessing (null when unresolved), no auto-lockout until PO sets numeric values, mandatory expiry on support-access grants, minimum audit granularity, redaction/allowlist, append-only controls, notification mechanics, hashing/correlation implementation | Must comply with approved D-26 principles. |
| F-01 mapping application sequencing | D-24 approved; apply by change-controlled doc batch. |
| F-04/F-23 doc-control wording/AC insertion | No baseline-source-doc edits without approved change control. |
| D-23 acceptance-criteria template, D-25 terminology addendum | Engineering drafts; PO acknowledgement where noted. |
| Internal API contract/transport details | D-22 ACKNOWLEDGED boundary; server-side validation required. |

## 4. Pilot-launch decisions that can be deferred

(Do not block Phase 1 implementation.)

- D26-C1 Notification channels.
- D26-C2 Notification retry/backoff/escalation SLA.
- D26-C3 Emergency max duration numeric value (if emergency feature enabled).
- D26-C4 Emergency notification timing/SLA (if enabled).
- D26-C5 Pilot audit-log retention period (must be decided before Pilot launch, not before Phase 1).
- D-13 Report templates/formats (F-13).
- D-05/D-19/D-20, D-04/D-06/D-07/D-17, D-08/D-09/D-10/D-11, D-12/D-18/D-27 per phase gates.

## 5. Pre-production decisions

- D-14 hosting/region/RPO/RTO/SLO values.
- D-26 production retention/legal archival/purge/legal hold.
- D-26 production alerting/SLA/tamper-evidence.
- MFA/session/recovery hardening review and any production-only policy tightening.
- Backup/restore evidence and incident runbooks.

## 6. Exact Phase 1 entry criteria

Phase 1 may start only when all are true:

1. PO decisions P1–P8 above are recorded (and P9/P10 decided or explicitly deferred as disabled features).
2. Repo strategy remains Monorepo (resolved) and PO approves app directory structure proposal.
3. Stack/provider confirmed (D-02 condition satisfied) and initial scaffold approved.
4. D-03 Phase 1 blockers resolved/deferred with default-deny.
5. D-26 spec review disposition recorded; A1/A2 decided; collection defaults set to "do not store" where undecided.
6. CI + isolated dev/test environment ready; no production data.
7. Phase 1 vertical-slice plan approved (identity/tenancy/membership/RBAC/RLS/audit baseline).
8. Tenant isolation test strategy and testable authz rules prepared.
9. Change-control path for F-01/F-04/F-23 doc updates agreed (no silent baseline edits).

## 7. Remaining genuine blockers, with evidence and impact

| Blocker | Evidence | Impact |
|---|---|---|
| Stack/provider not confirmed | D-02 APPROVED WITH CONDITION; F-29 repo identity resolved but stack/provider pending | Cannot scaffold/implement auth/DB/storage safely |
| D-03 permitted-role scope undefined | D-03 OPEN for unspecified permissions | Unsafe role-admin implementation risk |
| D-03 IT Manager membership management undefined | Not explicitly granted | Privilege escalation ambiguity |
| D-03 ownership transfer/recovery undefined | Capability concept only; no mechanism | Tenant lockout or unsafe recovery risk |
| D26-A1 identifier mode undecided | D-26 spec PENDING PO REVIEW | Audit schema may over-collect PII |
| D26-A2 IP/UA mode undecided | D-26 spec PENDING PO REVIEW | Privacy/forensics trade-off unresolved; default must be no-store until decided |
| D-26 spec review not completed | PENDING PRODUCT OWNER REVIEW | Security implementation lacks reviewed spec baseline |
| App directory structure not proposed/approved | Monorepo approved; structure pending | Cannot start scaffold |
| F-29 technical baseline absent in code | No app source/config/CI/env evidence | No implementation baseline |
| F-01/F-04/F-23 doc-control unresolved | Source docs unchanged; contradictions/gap remain | Traceability/authority confusion (doc-control, not product-policy) |

**Verdict:** READY FOR PRODUCT OWNER DECISIONS. No implementation started.