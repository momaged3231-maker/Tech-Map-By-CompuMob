# D-26 Pilot-Minimum Decision Package

**Date:** 2026-12-21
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

## 2. Classification

- **A.** Required before Phase 1 security implementation.
- **B.** Required before Pilot launch.
- **C.** Required before Production.
- **D.** Engineering-owned implementation detail.

## 3. Compact decision table (PO-answerable)

| ID | Class | Exact PO question | Recommended default (NOT approved) | Security/privacy trade-off | If unresolved |
|---|---|---|---|---|---|
| D26-A1 | A | How should unauthenticated actors be attributed (login failure/reset) — store raw identifier, hashed fingerprint only, or both? | **Hashed fingerprint only** (salted server-side hash) + no raw identifier in audit metadata. | Hashed-only reduces PII exposure; raw aids manual support correlation. Both increases exposure. | Cannot safely implement auth-audit schema/logging; risk of accidental PII/secret logging. |
| D26-A2 | A | When tenant cannot be safely resolved, may audit events store tenant as null? (Recommended yes.) | **Yes, tenant_id null when not safely resolvable; never guess tenant.** | Null preserves isolation/no-guessing; missing tenant reduces tenant-scoped triage. | Implementers may guess tenant from input, creating isolation/privacy risk. |
| D26-A3 | A | What IP/User-Agent storage mode is allowed in Pilot audit logs: raw, masked/truncated, hashed, or do not store? | **Masked/truncated IP + truncated User-Agent** for Pilot; no full raw UA payload required. | More detail helps forensics/abuse detection; more data increases privacy/compliance risk. | Audit schema/collection cannot be finalized; may over-collect or under-collect sensitive data. |
| D26-A4 | A | Are failed-login thresholds/lockout enabled in Phase 1/Pilot, or logging-only until PO sets numeric values? | **Logging + aggregation events only until PO sets numeric window/threshold/lockout values; no automatic lockout by default.** | Lockout reduces abuse but can cause denial-of-service/support burden; logging-only preserves evidence with lower availability risk. | Unsafe defaults may be invented, or no detection control implemented. |
| D26-A5 | A | For ordinary support access, who may approve: Tenant Owner only, or Tenant Owner or Tenant Admin? | **Tenant Owner or Tenant Admin** (explicit approval recorded). | Owner-only is stricter but operationally slower; Owner/Admin gives coverage but wider trust surface. | Support-access workflow cannot be implemented; either blocked support or unsafe access. |
| D26-A6 | A | What minimum support-access time limit policy applies (fixed max duration or mandatory expiry field set per request)? | **Mandatory expiry on every request; max duration set by PO before Pilot.** (No numeric default invented.) | Short limits reduce exposure; long limits ease support. | Access may become standing/overbroad, violating approved principles. |
| D26-A7 | A | Is emergency access allowed in Pilot, and who is eligible/approver? | **Allowed only for critical security incidents; eligible Platform Operator security/ops role only; approver = designated Compu Mob security lead/owner (named process) with mandatory post-incident review.** | Enables incident response; weak eligibility/approval creates tenant-isolation bypass risk. | Emergency path either unusable during incident or implemented ad hoc without controls. |
| D26-A8 | A | Minimum audit action granularity for support access: session start/end + privileged actions only, or all reads/writes? | **Session start/end + all privileged/write/export actions + access grant/deny/revoke/expire; reads logged at category level where feasible.** | Full read logging gives strongest evidence but noisy/costly; minimum privileged-action logging may miss misuse. | Implementation may be too coarse for accountability or too invasive/costly. |
| D26-B1 | B | Which notification channels are mandatory for required events (in-app, email, both)? | **In-app required; email also required for emergency/support-access/lifecycle/ownership-transfer events.** | More channels improve delivery; increase complexity/PII surface. | Required notifications may not reach Tenant Owner/Admin. |
| D26-B2 | B | If notification delivery fails, what is the minimum handling? | **Retry with configurable attempts; mark failed; create audit/ops alert; do not roll back source audit event; show status in admin view.** | Retries improve reach; silent failure loses trust. | Failures may be unnoticed, weakening approved notification principle. |
| D26-B3 | B | What is the emergency-access max duration/expiry default for Pilot? | **PO must set a short max duration before Pilot; mandatory auto-expiry.** (No numeric default invented.) | Short duration limits blast radius; too short disrupts incident handling. | Emergency sessions may remain open too long. |
| D26-B4 | B | What customer-notification timing is required for emergency access? | **Notify Tenant Owner/Admin at access grant and at post-incident review completion; if grant-time delivery fails, record failure and escalate immediately.** | Immediate notice maximizes transparency; delivery may fail during incidents. | Emergency access may occur without timely tenant awareness. |
| D26-B5 | B | What audit-log retention period applies for Pilot (before Production legal policy)? | **PO sets Pilot retention period before Pilot launch; Production retention/legal archival remains OPEN until before Production.** | Longer retention aids investigations; shorter limits privacy/cost. | Logs may be purged too early or retained without policy basis. |
| D26-B6 | B | Which audit export formats/scope are allowed in Pilot (linked D-03/D-13)? | **CSV export for authorized audit-evidence scope only; Tenant Owner full export by explicit confirmation; Auditor audit-evidence export as approved; no tenant-role delete.** | Limited formats reduce complexity/leakage; broader export increases data-handling risk. | Export feature may conflict with D-03 boundaries or be unusable. |

## 4. Remaining unresolved decisions by class

### A — Required before Phase 1 security implementation
D26-A1, D26-A2, D26-A3, D26-A4, D26-A5, D26-A6, D26-A7, D26-A8.

### B — Required before Pilot launch
D26-B1, D26-B2, D26-B3, D26-B4, D26-B5, D26-B6.

### C — Required before Production
- Production retention durations and legal archival/purge process.
- Legal-hold authority and workflow.
- Final IP/UA privacy/compliance policy.
- Production alerting/escalation SLAs.
- Emergency access formal runbook and compliance review.
- Tamper-evidence requirement (hash chaining/signature) decision.

### D — Engineering-owned implementation detail (no PO policy value)
- Audit table/index/schema mechanics and event taxonomy naming.
- Metadata allowlist/denylist implementation.
- Hashing algorithm/salt management for fingerprints.
- Idempotent notification job mechanics and queue technology.
- Correlation ID propagation.
- Log storage partitioning/performance.
- Admin UI layout for audit/notification status.

## 5. Minimum PO decisions to unblock D-26 for Phase 1

The Product Owner must decide **D26-A1 through D26-A8** (or explicitly accept a documented default where stated). Until then, D-26 remains Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW.
