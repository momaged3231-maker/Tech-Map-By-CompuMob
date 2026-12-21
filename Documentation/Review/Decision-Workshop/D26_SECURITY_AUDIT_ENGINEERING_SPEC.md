# D-26 Security Audit Events — Engineering Specification

**Date:** 2026-12-21 (P6 alignment applied 2026-12-21)
**Status:** P6 ACCEPTED WITH REQUIRED CORRECTIONS (corrections applied in `93af939`). Accepted as a constrained Foundation/Phase 1 security baseline. Remaining open/conditional items remain OPEN and are not approved by implication.
**PO-approved principles (2026-12-21):** see `PRODUCT_OWNER_DECISION_REGISTER.md` (D-26). This spec does **not** add PO approvals. Numeric values/retention windows/thresholds are **OPEN** unless explicitly approved by PO.

## 1. Purpose and boundaries

- Provide an append-only audit event model for security-sensitive and approved business events.
- Support tenant isolation, forensic traceability, and D-03 role visibility.
- Notifications are operational signals only; they do not replace audit events.
- This spec defines engineering behavior; any new product/security policy beyond PO-approved principles requires explicit PO approval.

## 2. Event schema (engineering specification)

### 2.1 Required fields (minimum)

| Field | Type/shape | Required | Notes |
|---|---|---:|---|
| `event_id` | UUID | Yes | Unique per event. |
| `event_type` | enum/string (controlled catalog) | Yes | See §3. |
| `occurred_at` | UTC timestamp | Yes | Server time. |
| `recorded_at` | UTC timestamp | Yes | Server persistence time. |
| `tenant_id` | UUID nullable | Conditional | Null only for unauthenticated/pre-tenant-resolution events where tenant cannot be safely resolved. |
| `actor_type` | enum | Yes | `tenant_user`, `platform_operator`, `system`, `unauthenticated`, `external_service` (only if approved). |
| `actor_user_id` | UUID nullable | Conditional | Null for unauthenticated/system events. |
| `actor_membership_id` | UUID nullable | Conditional | For tenant-user actions when membership context exists. |
| `actor_display_label` | text nullable | No | Non-secret display label snapshot; avoid raw email unless PO approves. |
| `target_type` | string/enum | Conditional | e.g., tenant, membership, role_assignment, session, support_access_request. |
| `target_id` | UUID/string nullable | Conditional | Target identifier when applicable. |
| `outcome` | enum | Yes | `success`, `failure`, `denied`, `expired`, `revoked`, `detected`. |
| `failure_reason_code` | enum/string nullable | Conditional | Required for failures; no secrets. |
| `correlation_id` | string/UUID | Yes | Request/trace correlation. |
| `session_id` | UUID/token-id hash nullable | Conditional | Never raw session token. |
| `source_ip` | NOT COLLECTED by default | Conditional | **Default NOT COLLECTED.** No IP collection may be implemented/enabled without explicit PO approval (§5.3). |
| `user_agent` | NOT COLLECTED by default | Conditional | **Default NOT COLLECTED.** No User-Agent collection may be implemented/enabled without explicit PO approval (§5.3). |
| `request_origin` | enum/string nullable | No | web/api/system/internal. |
| `data_classification` | enum | Yes | e.g., `security_audit`. |
| `severity` | enum | Yes | info/warn/high/critical (engineering taxonomy). |
| `metadata` | JSON object | Yes | Safe structured metadata only; see §5. |

### 2.2 Optional/context fields

`support_access_id`, `impersonation_session_id` (never raw token), `approval_id`, `notification_id` refs, `aggregation_window_id`, `count` (for aggregate summaries), `first_seen_at`, `last_seen_at`, `customer_notified_at` (metadata/event ref), `review_case_id`.

### 2.3 Immutability fields

`schema_version`, `event_hash`/chain pointer (engineering option, OPEN), `written_by_service`. No `updated_at` mutation path.

## 3. Mandatory event catalog (PO-approved)

Each event below is mandatory when applicable:

| Event type | Minimum trigger | Notes |
|---|---|---|
| `auth.login.success` | Successful login | Separate event per attempt outcome. |
| `auth.login.failure` | Failed login attempt | **Each failed attempt is a separate event**; also feed aggregation (§6). |
| `auth.logout` | User-initiated logout/session end |  |
| `auth.mfa.enrollment` | MFA enrolled/activated |  |
| `auth.mfa.challenge` | MFA challenge issued/completed (as designed) | No OTP/secret. |
| `auth.mfa.failure` | MFA challenge failed | No OTP/secret. |
| `auth.password.reset_or_recovery` | Password reset/recovery requested/completed/failed as applicable | Split into subtypes in implementation; PO catalog requirement satisfied. |
| `auth.session.revocation` | Session revoked/invalidated | Includes admin/system revocation. |
| `membership.invitation` | Invitation created/sent/resent/cancelled as applicable |  |
| `membership.change` | Membership changed |  |
| `membership.revocation` | Membership revoked/removed/disabled |  |
| `rbac.role.assignment` | Role assigned |  |
| `rbac.role.change` | Role changed/removed |  |
| `tenant.ownership.transfer` | Ownership transfer initiated/completed/failed | Explicit confirmation/audit required by D-03. |
| `tenant.lifecycle.suspend` | Tenant suspended |  |
| `tenant.lifecycle.reactivate` | Tenant reactivated |  |
| `tenant.lifecycle.deactivate` | Tenant deactivated |  |
| `platform.support_access` | Platform Operator support access requested/approved/denied/started/ended/emergency-used/reviewed (subtypes) | No automatic standing access. |

## 4. Unauthenticated actor attribution (PO-approved P5)

**Approved mode (P5): BOTH raw identifier and salted hash.**

- For unauthenticated events (failed login, recovery/reset attempts before authentication), set `actor_type=unauthenticated`, `actor_user_id=null`, `actor_membership_id=null`.
- `tenant_id` is set only when tenant can be resolved from a **validated, non-secret** trusted context (e.g., verified tenant-specific route/token context already validated server-side). Otherwise `tenant_id=null`.
- Never infer tenant from free-text input, email domain guesses, or user-supplied tenant name.
- Store `subject_fingerprint` = one-way salted hash of normalized identifier (server-side salt/pepper; implementation specifics OPEN). Store raw identifier only under the safeguards below.
- Raw identifier safeguards (mandatory):
  - Encrypt raw identifier at rest.
  - Restrict raw identifier access to authorized security personnel.
  - Never expose raw identifier in ordinary Audit Log UI.
  - Never log passwords, tokens, secrets, OTPs, recovery codes, cookies, or authorization headers.
  - Define retention and deletion policy for raw identifier before Production (OPEN — requires PO decision).
- Encryption/key-management implementation specifics are OPEN (engineering-owned to propose; not approved here).

## 5. Privacy and secret-redaction controls

### 5.1 Never log (absolute)
- Passwords, password hashes, OTPs, MFA secrets, recovery codes.
- Access/refresh tokens, session cookies, API keys, authorization headers.
- Secret reset links/tokens or raw magic-link tokens.
- Full request/response bodies for auth endpoints.

### 5.2 Sensitive / restricted
- Raw unauthenticated identifier: allowed only per §4 P5 safeguards (encrypted at rest, restricted access, not shown in ordinary Audit Log UI).
- Support-access justification text: may contain sensitive context; store minimum necessary, access-controlled.
- Customer notification contact details: store references/metadata, not secrets.

### 5.3 IP/User-Agent collection (P6 alignment)

- **Default: NOT COLLECTED.**
- No IP/UA collection may be implemented or enabled without explicit Product Owner approval.
- This is separate from the already-approved P5 raw identifier + salted hash decision.
- If/when PO later approves collection, storage mode (raw/masked/truncated/hashed), access, and retention require explicit PO decisions.

## 6. Failed-login aggregation windows and thresholds

**PO-approved principle:** each failed login attempt is a separate event, with windowed aggregation for attack detection.

**Engineering spec (no numeric values approved):**
- Emit one `auth.login.failure` audit event per failed attempt (separate event).
- Also maintain aggregation counters keyed by `subject_fingerprint` and, where safely available, tenant/auth route context that is safely resolved (no IP/UA counters unless IP/UA collection is later explicitly approved).
- Aggregation windows and thresholds are **OPEN**. Implementation must support configurable values (e.g., `WINDOW_MINUTES`, `FAILURE_THRESHOLD`, `LOCKOUT_DURATION_MINUTES`) without code change.
- When a threshold is crossed, emit an additional aggregation event (e.g., `auth.login.failure_aggregation.threshold_exceeded`) with count/window metadata; do not suppress individual failure events.
- Alerting/escalation destinations are OPEN.
- Do not use aggregation to hide or delete individual failure events.
- No automatic lockout values are approved here.

## 7. Retention schedule and legal-hold/archive considerations

**PO-approved principle:** exact retention periods and legal archival/purge processes remain open until specified before Production.

**Engineering spec:**
- Audit store is append-only; no tenant-role modification/deletion.
- Define retention classes: `security_audit`, `support_access_audit`, `tenant_lifecycle_audit` (same default until PO decides).
- Retention duration values: **OPEN**.
- Legal hold: when a hold is active, prevent purge/archive deletion for in-scope records; hold authority/process OPEN.
- Archive/export for legal/compliance: allowed only by authorized process; export action must itself be audited.
- Raw identifier retention/deletion policy (P5): define before Production (OPEN).
- Before Production, PO/legal must approve retention durations, archival location, purge process, and hold workflow.

## 8. Notification delivery, retries, failures, and escalation

**PO-approved principles:** Tenant Owner and Tenant Admin must be notified of ordinary/emergency Platform Operator support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes. Notifications do not replace audit events.

**Engineering spec (no numeric values approved):**
- Create notification records for required events with: `notification_id`, event ref, tenant, recipient role/user targets, channel, status, attempts, last_attempt_at, last_error (safe).
- Delivery channels: **OPEN** (in-app/email/etc.).
- Retries: configurable attempts/backoff; values OPEN.
- Failure handling: delivery failures must be operationally detected and handled. On failure, mark `failed` after configured attempts, create operational alert/audit event for notification delivery failure, and do not roll back or suppress the underlying audit event.
- Escalation: if delivery fails for mandatory recipients, escalate via operations path (mechanism/SLA/timing OPEN) and keep visible in admin audit/notification status view.
- Emergency support access uses highest-priority delivery path available when implemented/enabled; if contact delivery fails, record failure and require incident-review follow-up.
- Do not invent channels, retry counts, SLAs, or escalation timings.

## 9. Emergency access (separate path; may be deferred/disabled for Pilot)

**PO-approved principles:** Platform Operators have no automatic standing access to tenant data. Emergency access is a separate path only for critical security incidents, with documented justification, customer notification, and mandatory post-incident review.

**P6 alignment:** Emergency Access may be explicitly deferred/disabled for Pilot. Do not treat Emergency Access as a Phase 1 blocker when explicitly disabled.

**Engineering spec (applies only if/when enabled):**
- **Eligibility:** named Platform Operator roles approved by Compu Mob security/operations (exact role list OPEN). No standing access.
- **Authorization:** break-glass request requires incident ticket/reference, reason category, scope (tenant/resources/actions), requester identity, approver identity (per policy OPEN), and start/end time. MFA required for operator.
- **Expiry:** time-limited access; exact max duration OPEN. Automatic expiry/revocation at end time.
- **Workflow:** request -> authorize -> customer notification event created -> access granted (scoped) -> actions audited -> access revoked/expired -> mandatory post-incident review record -> closure.
- **Customer notification:** notify Tenant Owner and Tenant Admin (mandatory recipients) at grant time and at review completion; delivery failures handled per §8.
- **Post-incident review:** mandatory; includes who accessed, why, scope, actions taken, notification evidence, and remediation. Review completion is audited.

## 10. Support access (ordinary) — approver rule resolved

**PO-approved principles:** ordinary support access requires explicit Tenant Owner or Tenant Admin approval, purpose, scope, time limit, and audit logging. No automatic standing Platform Operator access.

**P6 alignment:** The approved approver rule is **Tenant Owner OR Tenant Admin**. This rule is RESOLVED and must not be reopened. The support-access feature may remain disabled in Pilot until its complete workflow is implemented.

**Engineering spec (applies only if/when enabled):**
- `support_access.requested` (who requested, purpose, scope, requested duration).
- `support_access.approved` / `support_access.denied` (Tenant Owner/Admin approver identity, decision, reason).
- `support_access.granted` (effective scope, start/end/expiry).
- `support_access.session.started` / `support_access.session.ended`.
- `support_access.action` (privileged action granularity; see below).
- `support_access.revoked` / `support_access.expired`.
- `support_access.emergency.granted` / `support_access.emergency.review_completed` (emergency only when enabled).

**Auditable actions during support access:** read/view sensitive record categories (as approved), export/download, configuration change, membership/role change, data correction, impersonation-equivalent access, and any write action. Exact action-level granularity is OPEN (engineering-owned minimum: session start/end plus privileged actions; final granularity before enabling feature).

## 11. Audit export (permissions resolved; implementation may be deferred)

**P6 alignment:** Audit Export implementation may be explicitly deferred/disabled for Pilot. Do not treat Audit Export as a Phase 1 blocker when explicitly disabled.

**Approved export permissions (do not reopen):**
- Auditor: permitted audit-evidence export within authorized scope.
- Tenant Owner: full tenant export under explicit confirmation and audit.

Unresolved (OPEN, not approved): exact dataset boundaries, export formats, confirmation/delivery workflow, and any additional export permissions not explicitly approved. Do not expose undefined export paths.

## 12. Audit immutability and privileged infrastructure controls

**PO-approved principles:** audit events are append-only and cannot be modified/deleted by tenant roles.

**Engineering spec (no absolute-immutability claim):**
- **Tenant-facing application roles and APIs:** no audit update/delete endpoints; no tenant-role mutation path.
- **Database permissions and controlled audit-event insertion:** append-only table design; revoke UPDATE/DELETE for tenant-facing roles; grant INSERT only to controlled service role/path.
- **Privileged infrastructure and administrative access paths:** production data changes prohibited by policy; any emergency infrastructure action requires controlled break-glass, separate infra audit trail, and post-action review.
- **Separately audited break-glass procedures:** required for any privileged infra path that could affect audit records.
- **Integrity option (OPEN):** hash chaining/signature for tamper evidence.
- **Backups/restores:** audited operational events; restore does not permit selective audit-row deletion.
- **Access control:** audit read/export follows D-03 and approved export permissions.

This section distinguishes application-level append-only controls from privileged infrastructure controls. It does **not** claim absolute or mathematically guaranteed immutability.

## 13. OPEN items (no invention)

| Item | Class | Notes |
|---|---|---|
| Failed-login aggregation thresholds/windows/automatic lockout values | Engineering/PO policy | OPEN. |
| Audit retention durations, legal-hold periods, purge schedules | Production/PO-legal | OPEN. |
| Raw-identifier retention/deletion policy (P5 requires definition before Production) | Production/PO policy | OPEN. |
| Notification channels, retry counts, SLAs, escalation windows | Pilot-launch/PO-ops | OPEN. |
| Emergency Access eligibility, approvers, duration, enablement | Conditional/PO policy | OPEN; feature may be deferred/disabled. |
| Encryption/key-management implementation specifics for raw identifier | Engineering-owned | OPEN (must satisfy P5 safeguards). |
| IP/UA collection (any mode) | PO policy | OPEN; default NOT COLLECTED. |
| Audit export dataset boundaries/formats/confirmation/delivery workflow | Conditional/PO policy | OPEN; permissions already resolved. |
| Hash chaining/signature tamper evidence | Engineering/PO | OPEN. |
| Support-access action-level granularity details | Engineering-owned (before enabling) | OPEN. |

## 14. Review gate

D-26 principles are PO-approved (2026-12-21). P5 is resolved (BOTH raw identifier + salted hash with safeguards). P6 disposition is **ACCEPTED WITH REQUIRED CORRECTIONS**; corrections were applied in `93af939`. This specification is accepted as a **constrained Foundation/Phase 1 security baseline**. Remaining open/conditional items (Section 13) are not approved by implication and must not be treated as fully approved.
