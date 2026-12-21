# D-26 Pilot-Minimum Decision Package (Corrected)

**Date:** 2026-12-21 (corrected)
**Status:** Decision-preparation only. D-26 = **Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW**. No new security policy approved.
**Sources:** `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md`, `D26_PRODUCT_OWNER_DECISION_BRIEF.md`, PO-approved D-26 principles.

## 1. PO-approved principles (fixed, not reopened)

- Each failed login attempt is a separate event, with windowed aggregation for attack detection.
- Never log passwords, tokens, or secrets.
- Mandatory event catalog approved (login success/failure, logout, MFA enrollment/challenge/failure, password reset/recovery, session revocation, membership invitation/change/revocation, role assignment/change, ownership transfer, tenant suspend/reactivate/deactivate, Platform Operator support access).
- Platform Operators have no automatic standing access to tenant data.
- Ordinary support access requires explicit Tenant Owner or Tenant Admin approval, purpose, scope, time limit, and audit logging.
- Emergency access is separate path only for critical security incidents, with documented justification, customer notification, and mandatory post-incident review.
- Audit events are append-only and cannot be modified/deleted by tenant roles.
- Exact retention periods and legal archival/purge processes remain open until specified before Production.
- Tenant Owner and Tenant Admin must be notified of ordinary/emergency support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes.
- Notifications do not replace audit events.

## 2. Corrected classification

- **A. Product Owner policy decisions that materially affect privacy, access, or security** (needed before the related capability is implemented/enabled).
- **B. Engineering-owned implementation details** (can be specified without inventing business policy; must comply with approved principles).
- **C. Pilot-launch decisions that do not block Phase 1 implementation**.

## 3. Compact PO decision table (only A items)

| ID | Exact PO question | Recommended default (NOT approved) | Security/privacy trade-off | If unresolved |
|---|---|---|---|---|
| D26-A1 | Unauthenticated actor attribution: store raw identifier, salted hashed fingerprint only, or both? | **Salted hashed fingerprint only**; no raw identifier in audit metadata. | Hashed-only reduces PII exposure; raw aids manual support correlation. Both increases exposure. | Blocks auth-audit schema decision; risk of over-collection. |
| D26-A2 | IP/User-Agent storage mode: raw, masked/truncated, hashed, or do not store? | **Masked/truncated IP + truncated User-Agent** (minimum needed for security investigation). | More detail aids forensics/abuse detection; more data increases privacy/compliance risk. | Blocks audit collection/storage policy; risk of over- or under-collection. |
| D26-A3 | Ordinary support access approver (if support-access feature is enabled): Tenant Owner only, or Tenant Owner or Tenant Admin? | **Tenant Owner or Tenant Admin**. | Owner-only stricter but slower; Owner/Admin gives coverage with wider trust surface. | Support-access feature cannot be enabled safely (feature may remain deferred). |
| D26-A4 | Emergency access in Pilot (if enabled): allow or defer? If allowed, who is eligible and who approves? | **Defer emergency-access feature for Pilot** unless PO explicitly needs it; if enabled, eligible only designated Compu Mob security/ops role, approval by designated Compu Mob security lead/owner, mandatory post-incident review. | Enables incident response; weak controls create isolation bypass risk. | Feature must remain disabled/deferred. |
| D26-A5 | Pilot audit export scope (before D-13 full report design): what can be exported and by whom in Pilot? | **Audit-evidence export only: Auditor and Tenant Owner as already approved; CSV; no tenant-role deletion.** | Limited scope reduces leakage; broader export increases data-handling risk. | Audit export feature remains deferred/disabled. |

## 4. Engineering-owned implementation details (B — no PO decision required)

These must comply with approved D-26 principles and must not invent business policy:

| ID | Engineering-owned detail | Fixed constraint |
|---|---|---|
| D26-B1 | Null tenant when not safely resolvable | **No tenant guessing.** Store `tenant_id=null` when unresolved. |
| D26-B2 | Failed-login handling before numeric policy | Record every failed attempt as separate event; aggregate counters/events for detection; **no auto-lockout until PO sets numeric values**. |
| D26-B3 | Support-access mandatory expiry field | Every support-access grant must have expiry; no standing access. (Numeric max is PO policy if feature enabled.) |
| D26-B4 | Audit action granularity minimum | Session start/end + grant/deny/revoke/expire + privileged write/export/config/membership actions logged; read logging level implemented proportionally. |
| D26-B5 | Secret redaction/allowlist mechanics | Never log passwords/tokens/secrets/OTP/recovery codes/auth headers/cookies. |
| D26-B6 | Audit schema/immutability mechanics | Append-only storage; no tenant-role update/delete path; controlled service insert path. |
| D26-B7 | Notification retry mechanics | Retries/alerts allowed; notifications do not replace audit events; source audit event never rolled back. |
| D26-B8 | Correlation IDs, hashing algorithm, queue/job mechanics | Engineering choices; no policy invention. |

## 5. Pilot-launch decisions (C — do not block Phase 1)

| ID | Decision | When needed | Default handling until decided |
|---|---|---|---|
| D26-C1 | Notification channels (in-app/email/both) | Before Pilot launch | Keep notification feature minimal/disabled until decided; audit events remain mandatory. |
| D26-C2 | Notification retry/backoff/escalation SLA | Before Pilot launch | Engineering defaults only after PO approves channel/policy. |
| D26-C3 | Emergency-access max duration numeric value | Before Pilot launch (if emergency feature enabled) | Keep emergency feature disabled. |
| D26-C4 | Emergency customer-notification timing/SLA | Before Pilot launch (if enabled) | Keep emergency feature disabled. |
| D26-C5 | Pilot audit-log retention period | Before Pilot launch | Do not purge; define retention before Pilot launch. |
| D26-C6 | Production retention/legal archival/purge/legal hold | Before Production | OPEN. |
| D26-C7 | Tamper-evidence (hash chaining/signature) | Before Production (or earlier if PO requires) | Optional engineering enhancement, not approval. |

## 6. Minimum PO decisions to unblock D-26 for Phase 1

**Only D26-A1 and D26-A2 are required before Phase 1 security implementation work starts.**

- D26-A3 is required before enabling IP/UA collection in audit logs (can default to "do not store" until decided).
- D26-A4/A5 can be avoided by explicitly deferring support-access/emergency-access features.
- D26-A5 (export scope) can be avoided by deferring export feature.

This keeps PO focus on material privacy/access/security policy and does not force Pilot-launch decisions before Phase 1.