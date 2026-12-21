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
| D-26 principles | **Principles APPROVED** | No secrets logged; separate failed-login events + windowed aggregation; append-only audit; no tenant-role modify/delete; no automatic Platform Operator standing access. Ordinary support access requires explicit approval from **Tenant Owner OR Tenant Admin** (RESOLVED). Emergency access separate path with justification/notification/post-incident review. |
| P1 Tech Stack | **PROVISIONALLY APPROVED (Pilot)** | Recommended Pilot stack provisionally approved as in `TECH_STACK_RECOMMENDATION.md`. Not final Production hosting approval. Mandatory MFA for Tenant Owner/Admin still requires configuration and test evidence. |
| P2 Tenant Admin role assignment | **RESOLVED** | Tenant Admin may assign/revoke IT Manager, Engineer, Technician, Viewer, and Auditor only. Cannot assign/revoke Tenant Admin or Tenant Owner and cannot self-promote. Tenant Owner controls Tenant Admin assignments. |
| P3 IT Manager membership management | **RESOLVED** | IT Manager cannot invite/revoke memberships or assign/change roles. |
| P4 Sole Owner Recovery | **RESOLVED (controlled process)** | (1) Formal request from an organization representative; (2) verify organization identity and requester authority; (3) documented internal review/approval; (4) assign replacement Tenant Owner; (5) full audit trail and notifications to relevant parties. No automatic ownership change merely because support was contacted. Engineering workflow details must be defined before enabling the feature. |
| P5 D26-A1 unauthenticated identifier | **RESOLVED** | BOTH raw identifier and salted hash, with approved safeguards (encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention/deletion policy before Production). |
| P6 D-26 spec disposition | **ACCEPTED WITH REQUIRED CORRECTIONS** | Corrections applied in `93af939`. Accepted as constrained Foundation/Phase 1 security baseline. Not blanket approval of every optional feature or unresolved Production value. D26-A3/D26-A4 remain conditional (canonical IDs). |
| D-26 export permissions | **RESOLVED (permissions approved)** | Auditor: audit-evidence export within permitted scope. Tenant Owner: may request full-tenant export under policy. Export implementation may be deferred; do not expose undefined export paths. |
| F-29 Repository strategy | **RESOLVED — Monorepo** | Existing repo `Tech-Map-By-CompuMob` contains both Documentation and application. Single project repo. Private. Separate application repository NOT REQUIRED. |

## 2. Remaining Product Owner decisions required before Phase 1

**None (Class A = 0).** P1–P6 are resolved/synchronized (see §1). No D-03 permission-boundary PO blocker remains open for Phase 1 foundation.

**Not a Phase 1 blocker (resolved/deferred with control):**
- **D-03 Ownership transfer** — Tenant Owner permission to transfer ownership to an eligible user, with explicit confirmation and immutable audit logging, is **already approved**. Unresolved: eligibility rules, transfer mechanics, sole-owner recovery interaction. Feature may be explicitly deferred if mechanics are not ready; deferral does not block Foundation.
- **D26-A2 IP/User-Agent storage mode** — engineering default **NOT COLLECTED**. Explicit PO approval required only before implementing/enabling collection. Open policy decision preserved.
- **P4 Sole Owner Recovery** — approved controlled process; engineering workflow details must be defined before enabling the feature (feature may remain disabled).

**Conditional only if feature enabled (otherwise explicitly defer feature; not Phase 1 blockers):**

| ID | Decision | Condition | Evidence |
|---|---|---|---|
| D26-A3 | Emergency access allow/defer + eligibility/approver | Required only if emergency-access feature enabled in Pilot | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |
| D26-A4 | Audit export implementation package (dataset boundaries/formats/confirmation/delivery workflow) | Required only if export feature enabled; permissions are already approved | `D26_PILOT_MINIMUM_DECISION_PACKAGE.md` |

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
- **None remaining (Class A = 0).** P1–P6 are resolved/synchronized.
- D26-A3/D26-A4: decide only if enabling Emergency Access / Audit Export; otherwise explicitly defer/disable those features (no Phase 1 block).

### B. Engineering readiness required before Phase 1
- Monorepo strategy remains resolved (done) and PO approves app directory structure proposal.
- P1 provisional Pilot stack recorded; mandatory MFA for Tenant Owner/Admin requires configuration and test evidence (provider capability is not proof). Not final Production hosting approval.
- D-03 P2/P3/P4 resolved; unspecified permissions remain default-deny.
- D-26 P6 accepted with required corrections (applied in `93af939`) as constrained Foundation/Phase 1 security baseline; D26-A1 (P5) resolved (BOTH raw identifier + salted hash with safeguards); **IP/User-Agent NOT COLLECTED by default** (PO approval required only before enabling collection).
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

| Blocker | Class | Evidence | Impact |
|---|---|---|---|
| App directory structure not proposed/approved | B | Monorepo approved; structure pending | Cannot start scaffold |
| MFA config+test evidence for Tenant Owner/Admin not produced | B | P1 provisional; D-02 mandatory MFA requires configuration and test evidence (capability is not proof) | Cannot claim auth readiness |
| CI + isolated dev/test environment not established | B | No app/CI/env evidence | Cannot gate changes |
| Tenant isolation implementation/evidence not produced | B | No DB/RLS/policy/tests | Cannot prove isolation |
| Technical baseline absent in code (no scaffold) | B | No app source/config | No implementation baseline |
| Phase 1 vertical-slice plan / authz test strategy not prepared | B | Required by exit criteria | No controlled implementation start |
| F-01/F-04/F-23 doc-control unresolved | B (doc control) | Source docs unchanged; contradictions/gap remain | Traceability/authority confusion (not product-policy) |

**Verdict:** NO remaining Product Owner Phase 1 decision blockers (P1–P6 resolved/synchronized). Phase 1 remains blocked by Engineering readiness (Class B) items above. D26-A3/D26-A4 remain conditional only if those features are enabled.