# Phase 0 Corrected Decision Package

**Date:** 2026-12-21 (consistency fix 2026-12-21)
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
| D-26 principles | **Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW** | No secrets logged; separate failed-login events + windowed aggregation; append-only audit; no tenant-role modify/delete; no automatic Platform Operator standing access. Ordinary support access requires explicit approval from **Tenant Owner OR Tenant Admin** (RESOLVED). Emergency access separate path with justification/notification/post-incident review. |
| D-26 export permissions | **RESOLVED (permissions approved)** | Auditor: audit-evidence export within permitted scope. Tenant Owner: may request full-tenant export under policy. Export implementation may be deferred; do not expose undefined export paths. |
| F-29 Repository strategy | **RESOLVED — Monorepo** | Existing repo `Tech-Map-By-CompuMob` contains both Documentation and application. Single project repo. Private. Separate application repository NOT REQUIRED. |

## 2. Remaining Product Owner decisions required before Phase 1

Only genuine blockers/required policy decisions:

| # | Decision | Why required before Phase 1 | Evidence |
|---|---|---|---|
| P1 | **Stack/provider confirmation** (D-02 condition/F-29): approve recommended stack or alternative; confirm Supabase Auth satisfies mandatory MFA for Tenant Owner/Admin in Pilot (configuration + test evidence required; capability is not proof) | Needed to start scaffold/auth implementation safely | `TECH_STACK_RECOMMENDATION.md`, D-02 record |
| P2 | **D-03 Tenant Admin permitted-role assignment scope** | Needed for membership/role admin authz | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P3 | **D-03 IT Manager membership-management permission (yes/no)** | Needed to avoid accidental privilege grant | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P4 | **D-03 Sole-owner recovery: minimum controlled recovery rule or explicit deferral** | Prevents tenant lockout/unsafe recovery | `D03_PHASE1_PERMISSION_BOUNDARY.md` |
| P5 | **D-26 spec review disposition**: accept with decisions or request changes | D-26 engineering spec is PENDING PO REVIEW | `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md` |

**Resolved (P6 alignment; not a Phase 1 blocker):**
- **D26-A1 (P5) Unauthenticated identifier mode** — **RESOLVED.** Approved mode = **BOTH raw identifier and salted hash**. Safeguards: encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention and deletion policy before Production. Not awaiting PO approval.

**Not a Phase 1 blocker (resolved/deferred with control):**
- **D-03 Ownership transfer** — Tenant Owner permission to transfer ownership to an eligible user, with explicit confirmation and immutable audit logging, is **already approved**. Unresolved: eligibility rules, transfer mechanics, sole-owner recovery interaction. Feature may be explicitly deferred if mechanics are not ready; deferral does not block Foundation.
- **D26-A2 IP/User-Agent storage mode** — engineering default **NOT COLLECTED**. Explicit PO approval required only before implementing/enabling collection. Open policy decision preserved.

**Only if feature enabled (otherwise explicitly defer feature; not Phase 1 blockers):**

| # | Decision | Condition | Evidence |
|---|---|---|---|
| P6-cond | **D26-A3 Emergency access allow/defer + eligibility/approver** | Required only if emergency-access feature enabled in Pilot | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |
| P7-cond | **D26-A4 Audit export implementation package** (dataset boundaries/formats/confirmation/delivery workflow) | Required only if export feature enabled; permissions are already approved | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |

Support-access approver policy is already RESOLVED (Owner OR Tenant Admin). Support-access scope/mandatory expiry/numeric max duration/auditable action granularity remain open workflow details; feature may remain disabled until complete workflow is approved and implemented.

## 3. Engineering decisions that do not require Product Owner approval

| Item | Constraint |
|---|---|
| App directory structure proposal (Monorepo) | Engineering proposal + PO approval of proposal artifact; not a product-policy decision. No dirs created now. |
| CI/dev/test environment setup | Must support isolated envs, no production data, RLS/auth tests. |
| Tenant isolation implementation details | Must satisfy D-01, D-03, 05-SECURITY_RBAC.md, RLS + server-side enforcement. |
| D-26 implementation details (B): no tenant guessing (null when unresolved), no auto-lockout until PO sets numeric values, support-access workflow controls (Owner OR Tenant Admin approval, purpose/scope/time limit/audit logging/mandatory expiry/no standing access), minimum audit granularity, redaction/allowlist, append-only controls, notification mechanics, hashing/correlation implementation | Must comply with approved D-26 principles. |
| F-01 mapping application sequencing | D-24 approved; apply by change-controlled doc batch. |
| F-04/F-23 doc-control wording/AC insertion | No baseline-source-doc edits without approved change control. |
| D-23 acceptance-criteria template, D-25 terminology addendum | Engineering drafts; PO acknowledgement where noted. |
| Internal API contract/transport details | D-22 ACKNOWLEDGED boundary; server-side validation required. |

## 4. Pilot-launch decisions that can be deferred (do not block Phase 1)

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

### A. Product Owner decisions required before Phase 1
- P1–P5 recorded.
- P6-cond/P7-cond either decided or explicitly deferred as disabled features (only if those features are enabled).

### B. Engineering readiness required before Phase 1
- Monorepo strategy remains resolved (done) and PO approves app directory structure proposal.
- Stack/provider confirmed (D-02 condition satisfied) and initial scaffold approved.
- D-03 Phase 1 blockers resolved/deferred with default-deny (ownership-transfer feature may be deferred; permission already approved).
- D-26 spec review disposition recorded; D26-A1 (P5) resolved (BOTH raw identifier + salted hash with safeguards); **IP/User-Agent NOT COLLECTED by default** (PO approval required only before enabling collection).
- CI + isolated dev/test environment ready; no production data.
- Phase 1 vertical-slice plan approved (identity/tenancy/membership/RBAC/RLS/audit baseline).
- Tenant isolation test strategy and testable authz rules prepared.
- Change-control path for F-01/F-04/F-23 doc updates agreed (no silent baseline edits).

### C. Features that can remain disabled/deferred without blocking Phase 1
- Ownership transfer feature (permission approved; mechanics/eligibility/safe-owner recovery may be deferred).
- Support-access workflow feature (approver policy already resolved; implementation/workflow details may remain disabled).
- Emergency access feature.
- Audit export feature (permissions already approved; implementation may remain disabled).
- IP/User-Agent collection (default NOT COLLECTED).
- Notifications delivery beyond audit events.
- Offline sync (Phase 6), reports (Phase 5/7), drawings advanced features, discovery/monitoring, billing/quotas.

## 7. Remaining genuine blockers, with evidence and impact

| Blocker | Evidence | Impact |
|---|---|---|
| Stack/provider not confirmed | D-02 APPROVED WITH CONDITION; stack/provider pending | Cannot scaffold/implement auth/DB/storage safely |
| D-03 Tenant Admin permitted-role assignment scope undefined | D-03 OPEN for unspecified permissions | Unsafe role-admin implementation risk |
| D-03 IT Manager membership-management permission undefined | Not explicitly granted | Privilege escalation ambiguity |
| D-03 sole-owner recovery undefined (ownership transfer permission approved; mechanics may be deferred) | Recovery rule not defined | Tenant lockout/unsafe recovery risk; transfer feature may be deferred without blocking Foundation |
| D26-A2 IP/UA collection (default NOT COLLECTED) | D-26 spec PENDING PO REVIEW | No Phase 1 block; PO approval required only before enabling collection |
| D-26 spec review not completed | PENDING PRODUCT OWNER REVIEW | Security implementation lacks reviewed spec baseline |
| App directory structure not proposed/approved | Monorepo approved; structure pending | Cannot start scaffold |
| Technical baseline absent in code | No app source/config/CI/env evidence | No implementation baseline |
| F-01/F-04/F-23 doc-control unresolved | Source docs unchanged; contradictions/gap remain | Traceability/authority confusion (doc-control, not product-policy) |

**Verdict:** READY FOR PRODUCT OWNER DECISIONS. No implementation started.