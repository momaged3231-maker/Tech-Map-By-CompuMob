# D-26 Pilot-Minimum Decision Package (Corrected)

**Date:** 2026-12-21 (corrected; P6 alignment 2026-12-21)
**Status:** Decision-preparation only. D-26 principles APPROVED; P6 **ACCEPTED WITH REQUIRED CORRECTIONS** (corrections applied in `93af939`) as constrained Foundation/Phase 1 security baseline. No new security policy approved. Remaining open/conditional items remain OPEN.
**Sources:** `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md`, `D26_PRODUCT_OWNER_DECISION_BRIEF.md`, PO-approved D-26 principles.

## 1. PO-approved principles (fixed, not reopened)

- Each failed login attempt is a separate event, with windowed aggregation for attack detection.
- Never log passwords, tokens, or secrets.
- Mandatory event catalog approved (login success/failure, logout, MFA enrollment/challenge/failure, password reset/recovery, session revocation, membership invitation/change/revocation, role assignment/change, ownership transfer, tenant suspend/reactivate/deactivate, Platform Operator support access).
- Platform Operators have no automatic standing access to tenant data.
- Ordinary support access requires explicit approval from **Tenant Owner OR Tenant Admin**, with purpose, scope, time limit, and audit logging. (**RESOLVED — approved policy; do not reopen.**)
- Emergency access is separate path only for critical security incidents, with documented justification, customer notification, and mandatory post-incident review.
- Audit events are append-only and cannot be modified/deleted by tenant roles.
- Exact retention periods and legal archival/purge processes remain open until specified before Production.
- Tenant Owner and Tenant Admin must be notified of ordinary/emergency support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes.
- Notifications do not replace audit events.

## 2. Corrected classification

- **A. Product Owner policy decisions that materially affect privacy, access, or security** (needed before the related capability is implemented/enabled).
- **B. Engineering-owned implementation details** (can be specified without inventing business policy; must comply with approved principles).
- **C. Pilot-launch decisions that do not block Phase 1 implementation**.

## 3. Resolved D-26 policy (no PO decision requested)

| ID | Resolved policy | Status |
|---|---|---|
| D26-R1 | Ordinary Platform Operator support access approver = Tenant Owner **OR** Tenant Admin (explicit approval required). | **RESOLVED (approved policy).** |
| D26-R2 | Auditor audit-evidence export within permitted scope is an approved permission; Tenant Owner may request full-tenant export under policy. Export implementation may be deferred, but permission is not unapproved. | **RESOLVED (approved permissions; implementation deferred if needed).** |
| D26-R3 (P5) | Unauthenticated identifier mode = **BOTH raw identifier and salted hash**. Safeguards: encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention and deletion policy before Production. | **RESOLVED (approved P5).** |

## 4. Compact PO decision table (only A items)

| ID | Exact PO question | Recommended default (NOT approved) | Security/privacy trade-off | If unresolved |
|---|---|---|---|---|
| D26-A2 | IP/User-Agent storage mode: raw, masked/truncated, hashed, or do not store? (only before implementing/enabling collection) | **Engineering default: NOT COLLECTED.** Explicit PO approval required before implementing/enabling any collection. | More detail aids forensics/abuse detection; more data increases privacy/compliance risk. | If collection is enabled without PO decision, privacy risk. If not collected (default), no Phase 1 block. |
| D26-A3 | Emergency access (if feature enabled): allow in Pilot or defer? If allowed, who is eligible and who approves? | **Defer emergency-access feature for Pilot** unless explicitly needed; if enabled, designated Compu Mob security/ops role only, approved by designated Compu Mob security lead/owner, mandatory post-incident review. | Enables incident response; weak controls create isolation bypass risk. | Feature remains disabled/deferred. |
| D26-A4 | Audit export implementation package (only if export feature enabled): exact dataset boundaries, formats, confirmation, delivery workflow. What is approved for Pilot? | **Defer export feature until package approved.** If enabled: Auditor = audit-evidence dataset only (CSV); Tenant Owner = full-tenant export under explicit confirmation + audited delivery workflow; no other roles. | Limited scope reduces leakage; broader export increases handling risk. | Export feature remains disabled; no exposure of undefined export paths. |

## 5. Engineering-owned implementation details (B — no PO decision required)

These must comply with approved D-26 principles and must not invent business policy:

| ID | Engineering-owned detail | Fixed constraint |
|---|---|---|
| D26-B1 | Null tenant when not safely resolvable | **No tenant guessing.** Store `tenant_id=null` when unresolved. |
| D26-B2 | Failed-login handling before numeric policy | Record every failed attempt as separate event; aggregate for detection; **no auto-lockout until PO sets numeric values**. |
| D26-B3 | Support-access workflow controls (open details) | Approver is Owner OR Tenant Admin (resolved). Workflow must enforce explicit approval, purpose, scope, time limit, audit logging; mandatory expiry on every grant; no standing access. Numeric max duration and action granularity are open details to be specified before enabling feature. |
| D26-B4 | Support-access action granularity (minimum) | Log grant/deny/start/end/revoke/expire and all privileged write/export/config/membership actions; read logging proportional. Numeric/field-level granularity finalized before enabling feature. |
| D26-B5 | Secret redaction/allowlist mechanics | Never log passwords/tokens/secrets/OTP/recovery codes/auth headers/cookies. |
| D26-B6 | Audit schema/immutability mechanics | Append-only storage; no tenant-role update/delete path; controlled service insert path. |
| D26-B7 | Notification retry mechanics | Retries/alerts allowed; notifications do not replace audit events; source audit event never rolled back. |
| D26-B8 | Correlation IDs, hashing algorithm, queue/job mechanics | Engineering choices; no policy invention. |
| D26-B9 | Raw-identifier protection mechanics (P5) | Encrypt raw identifier at rest; restrict access to authorized security personnel; never expose in ordinary Audit Log UI. Encryption/key-management implementation specifics OPEN (engineering-owned to propose). |

## 6. Pilot-launch decisions (C — do not block Phase 1)

| ID | Decision | When needed | Default handling until decided |
|---|---|---|---|
| D26-C1 | Notification channels (in-app/email/both) | Before Pilot launch | Keep notification feature minimal/disabled until decided; audit events remain mandatory. |
| D26-C2 | Notification retry/backoff/escalation SLA | Before Pilot launch | Engineering defaults only after PO approves channel/policy. |
| D26-C3 | Emergency max duration numeric value | Before Pilot launch (if emergency feature enabled) | Keep emergency feature disabled. |
| D26-C4 | Emergency notification timing/SLA | Before Pilot launch (if enabled) | Keep emergency feature disabled. |
| D26-C5 | Pilot audit-log retention period | Before Pilot launch | Do not purge; define retention before Pilot launch. |
| D26-C6 | Production retention/legal archival/purge/legal hold | Before Production | OPEN. |
| D26-C7 | Tamper-evidence (hash chaining/signature) | Before Production (or earlier if PO requires) | Optional engineering enhancement, not approval. |
| D26-C8 | Raw-identifier retention/deletion policy (P5 safeguard) | Before Production | OPEN. |

## 7. Minimum PO decisions to unblock D-26 for Phase 1

**Required before Phase 1 security implementation starts:** none from D26-A1/A2 (A1 resolved by P5; A2 default NOT COLLECTED).

**Not a Phase 1 blocker (engineering default applies):** D26-A2 — IP/User-Agent **NOT COLLECTED** by default. Explicit PO approval required only before implementing/enabling collection. Open policy decision preserved for any future collection.

**Only if feature enabled (otherwise explicitly defer feature):** D26-A3 (emergency access), D26-A4 (export implementation package).

Support-access approver is already RESOLVED (Owner OR Tenant Admin). Unauthenticated identifier mode is already RESOLVED (P5: BOTH raw identifier + salted hash with safeguards). Support-access/emergency/export features may remain disabled until complete workflow is approved and implemented; deferring implementation does not reverse approved policy/permissions.
