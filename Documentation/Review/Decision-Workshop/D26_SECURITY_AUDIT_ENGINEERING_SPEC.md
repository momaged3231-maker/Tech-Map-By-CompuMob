# D-26 Security Audit Events — Engineering Specification

**Date:** 2026-12-21
**Status:** PENDING PRODUCT OWNER REVIEW (engineering specification).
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
| `source_ip` | masked/hash/raw (OPEN) | Conditional | Privacy decision OPEN. |
| `user_agent` | text truncated (OPEN) | Conditional | Privacy decision OPEN. |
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

## 4. Unauthenticated actor attribution (no tenant guessing)

- For unauthenticated events (failed login, recovery/reset attempts before authentication), set `actor_type=unauthenticated`, `actor_user_id=null`, `actor_membership_id=null`.
- `tenant_id` is set only when tenant can be resolved from a **validated, non-secret** trusted context (e.g., verified tenant-specific route/token context already validated server-side). Otherwise `tenant_id=null`.
- Never infer tenant from free-text input, email domain guesses, or user-supplied tenant name.
- Store `subject_fingerprint` = one-way hash of normalized identifier using server-side salt/pepper; do not store raw password/OTP/token. Raw identifier storage (email/username) is **OPEN** (privacy decision).
- Include `auth_method` and `failure_reason_code` (enum) without secret material.

## 5. Privacy and secret-redaction controls

### 5.1 Never log (absolute)
- Passwords, password hashes, OTPs, MFA secrets, recovery codes.
- Access/refresh tokens, session cookies, API keys, authorization headers.
- Secret reset links/tokens or raw magic-link tokens.
- Full request/response bodies for auth endpoints.

### 5.2 Sensitive / restricted (OPEN policy controls)
- Raw email/username on unauthenticated failures: OPEN (prefer hashed fingerprint).
- Source IP and user agent: OPEN (allow masking/truncation/pseudonymization by policy).
- Support-access justification text: may contain sensitive context; store minimum necessary, access-controlled.
- Customer notification contact details: store references/metadata, not secrets.

### 5.3 Redaction rules (engineering)
- Allowlist metadata keys per event type.
- Denylist/scan for secret-like keys (`password`, `token`, `secret`, `cookie`, `authorization`, `otp`).
- Truncate long free-text fields; reject binary payloads.

## 6. Failed-login aggregation windows and thresholds

**PO-approved principle:** each failed login attempt is a separate event, with windowed aggregation for attack detection.

**Engineering spec (no numeric values approved):**
- Emit one `auth.login.failure` audit event per failed attempt (separate event).
- Also maintain aggregation counters keyed by `subject_fingerprint` and, where safely available, `source_ip_hash` / `tenant_id` / `auth_route`.
- Aggregation windows and thresholds are **OPEN**. Implementation must support configurable values (e.g., `WINDOW_MINUTES`, `FAILURE_THRESHOLD`, `LOCKOUT_DURATION_MINUTES`) without code change.
- When a threshold is crossed, emit an additional `auth.login.failure_aggregation.threshold_exceeded` (or equivalent subtype) event with count/window metadata; do not suppress individual failure events.
- Alerting/escalation destinations are OPEN.
- Do not use aggregation to hide or delete individual failure events.

## 7. Retention schedule and legal-hold/archive considerations

**PO-approved principle:** exact retention periods and legal archival/purge processes remain open until specified before Production.

**Engineering spec:**
- Audit store is append-only; no tenant-role modification/deletion.
- Define retention classes: `security_audit`, `support_access_audit`, `tenant_lifecycle_audit` (same default until PO decides).
- Retention duration values: **OPEN**.
- Legal hold: when a hold is active, prevent purge/archive deletion for in-scope records; hold authority/process OPEN.
- Archive/export for legal/compliance: allowed only by authorized process; export action must itself be audited.
- Before Production, PO/legal must approve retention durations, archival location, purge process, and hold workflow.

## 8. Notification delivery, retries, failures, and escalation

**PO-approved principles:** Tenant Owner and Tenant Admin must be notified of ordinary/emergency support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes. Notifications do not replace audit events.

**Engineering spec (no numeric values approved):**
- Create notification records for required events with: `notification_id`, event ref, tenant, recipient role/user targets, channel, status, attempts, last_attempt_at, last_error (safe).
- Delivery channels: **OPEN** (in-app/email/etc.).
- Retries: configurable max attempts/backoff; values OPEN.
- Failure handling: mark `failed` after configured attempts; create operational alert/audit event for notification delivery failure; do not roll back the underlying audit event.
- Escalation: if delivery fails for mandatory recipients, escalate to Platform Operator operations queue (mechanism OPEN) and keep visible in admin audit/notification status view.
- Emergency support access uses highest-priority delivery path available; if contact delivery fails, record failure and require incident-review follow-up.

## 9. Emergency access eligibility, authorization, expiry, and review workflow

**PO-approved principles:** Platform Operators have no automatic standing access to tenant data. Emergency access is a separate path only for critical security incidents, with documented justification, customer notification, and mandatory post-incident review.

**Engineering spec:**
- **Eligibility:** named Platform Operator roles approved by Compu Mob security/operations (exact role list OPEN). No standing access.
- **Authorization:** break-glass request requires incident ticket/reference, reason category, scope (tenant/resources/actions), requester identity, approver identity (per policy OPEN), and start/end time. MFA required for operator.
- **Expiry:** time-limited access; exact max duration OPEN. Automatic expiry/revocation at end time.
- **Workflow:** request -> authorize -> customer notification event created -> access granted (scoped) -> actions audited -> access revoked/expired -> mandatory post-incident review record -> closure.
- **Customer notification:** notify Tenant Owner and Tenant Admin at grant time and at review completion; delivery failures escalated per §8.
- **Post-incident review:** mandatory; includes who accessed, why, scope, actions taken, notification evidence, and remediation. Review completion is audited.

## 10. Support access event granularity and auditable actions

**PO-approved principles:** ordinary support access requires explicit Tenant Owner or Tenant Admin approval, purpose, scope, time limit, and audit logging. Emergency access separate.

**Engineering spec (minimum granularity):**
- `support_access.requested` (who requested, purpose, scope, requested duration).
- `support_access.approved` / `support_access.denied` (Tenant Owner/Admin approver identity, decision, reason).
- `support_access.granted` (effective scope, start/end/expiry).
- `support_access.session.started` / `support_access.session.ended`.
- `support_access.action` (optional high-risk action granularity; see below).
- `support_access.revoked` / `support_access.expired`.
- `support_access.emergency.granted` / `support_access.emergency.review_completed`.

**Auditable actions during support access:** read/view sensitive record categories, export/download, configuration change, membership/role change, data correction, impersonation-equivalent access, and any write action. Exact action-level granularity is configurable; minimum is session start/end plus privileged actions.

## 11. Audit immutability and privileged infrastructure controls

**PO-approved principles:** audit events are append-only and cannot be modified/deleted by tenant roles.

**Engineering spec:**
- Database: append-only table design; revoke UPDATE/DELETE for tenant-facing roles; grant INSERT only to controlled service role/path.
- API: no update/delete endpoints for audit events.
- Admin/ops: production data changes prohibited by policy; any emergency infrastructure action requires controlled break-glass, separate infra audit trail, and post-action review.
- Integrity: optional hash chaining/signature (OPEN) for tamper evidence.
- Backups/restores: audited operational events; restore does not permit selective audit-row deletion.
- Access control: audit read/export follows D-03 (Tenant Owner/Admin as permitted; Auditor read/export for audit evidence as approved; no tenant role modifies/deletes).

## 12. OPEN items requiring PO decision before Production (or as noted)

- Retention durations and legal archival/purge process.
- Raw identifier vs hashed-only for unauthenticated subject fingerprint.
- Source IP/user-agent storage, masking, truncation.
- Aggregation window sizes and failure thresholds/lockout values.
- Notification channels, retry counts/backoff, escalation SLA.
- Emergency access max duration and approver policy.
- Audit export formats and exact dataset scope (linked to D-13/D-03).
- Legal-hold authority/workflow.

## 13. Review gate

D-26 principles are PO-approved (2026-12-21). This engineering specification is **PENDING PO REVIEW** and must not be treated as fully approved.
