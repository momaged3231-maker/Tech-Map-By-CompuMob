# D-26 Product Owner Decision Brief

**Date:** 2026-12-21 (P6 alignment 2026-12-21)
**Status:** Decision brief only. D-26 is **Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW**. P5/P6 approved corrections applied.
**Source:** `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md`.

## 1. How to read this brief

- **Previously approved PO principle/decision:** already decided by Product Owner. Not reopened here.
- **Engineering recommendation (pending PO review):** proposed implementation/spec detail. Requires PO review; not approved.
- **PO decision needed:** explicit value/policy choice still required from Product Owner.

## 2. Proposed rules / decision points

| # | Topic | Previously approved PO principle/decision | Engineering recommendation (pending review) | PO decision needed | Pilot vs Production | Security/operational trade-off |
|---|---|---|---|---|---|---|
| 1 | Failed-login event model | Each failed login attempt is a separate event, with windowed aggregation for attack detection. Never log passwords/tokens/secrets. | Emit one audit event per failed attempt; maintain aggregation counters; emit threshold-exceeded event when crossed; do not suppress individual events. | Approve aggregation model details; approve threshold/window values (none set). | Pilot: record separate failures and support aggregation. Production: tuned thresholds/alerting required. | Separate events improve forensics; aggregation enables detection but must not suppress individual events. |
| 2 | Login-failure thresholds/windows | Windowed aggregation for attack detection (principle). | Configurable `WINDOW_MINUTES`, `FAILURE_THRESHOLD`, `LOCKOUT_DURATION_MINUTES` (no values). | Set numeric threshold/window/lockout values. | Pilot/Production: no value approved. | Low thresholds reduce abuse but increase lockout/support load; high thresholds increase credential-stuffing risk. |
| 3 | Unauthenticated actor attribution (P5 RESOLVED) | **P5 approved:** BOTH raw identifier and salted hash. Safeguards: encrypt raw at rest; restrict raw access to authorized security personnel; never expose raw in ordinary Audit Log UI; never log passwords/tokens/secrets/OTPs/recovery codes/cookies/authorization headers; define retention and deletion policy before Production. | `actor_type=unauthenticated`, null actor IDs; `tenant_id` only when safely resolved from validated non-secret trusted context; never infer tenant from input/email domain guesses; store salted hash + encrypted raw identifier under safeguards. | Retention/deletion policy for raw identifier before Production (OPEN). | Pilot/Production: safeguards mandatory. | Raw+hash supports investigation and correlation; encryption/access restriction/retention policy required to limit PII exposure. |
| 4 | Secret/redaction controls | Never log passwords, tokens, or secrets. (P5 also: never log OTPs/recovery codes/cookies/authorization headers.) | Absolute denylist + metadata allowlist per event type. | Confirm any additional sensitive fields beyond approved list. | Pilot and Production: mandatory. | Strict redaction protects security but can reduce debugging detail. |
| 5 | IP/User-Agent collection (P6) | **P6 approved:** Default NOT COLLECTED. No IP/UA collection may be implemented/enabled without explicit PO approval. Separate from P5 raw identifier+hash decision. | Keep IP/UA fields out of collection by default; no collection path enabled. | If future collection is considered: approve mode (raw/masked/truncated/hashed), access, retention. | Pilot/Production: not collected by default. | Not collecting reduces privacy/compliance risk; limits some forensic signals. |
| 6 | Audit schema / immutability | Audit events are append-only and cannot be modified/deleted by tenant roles. | Append-only table; revoke UPDATE/DELETE for tenant-facing roles; INSERT only via controlled service path; no API update/delete; optional hash chaining/signature (OPEN). | Approve whether hash chaining/signature is required. | Pilot: append-only + no tenant modify/delete mandatory. Production: stronger tamper evidence may be required. | Hash chaining adds tamper evidence but complexity; DB controls rely on infra discipline. |
| 7 | Retention and legal hold | Exact retention periods and legal archival/purge processes remain open until specified before Production. | Retention classes; legal hold prevents purge; restore does not permit selective audit-row deletion; export actions audited. | Set retention durations, archival location, purge process, legal-hold authority/workflow; raw-identifier retention/deletion policy before Production. | Pilot: no production legal policy implied. Production: must be specified before Production. | Longer retention improves investigations/compliance but increases cost/privacy exposure. |
| 8 | Notification delivery/failure handling | Tenant Owner and Tenant Admin must be notified of ordinary/emergency Platform Operator support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes. Notifications do not replace audit events. | Notification records with status/attempts/errors; configurable retries/backoff (values OPEN); on failure mark failed, create operational alert/audit event, do not roll back/suppress underlying audit event; escalate via ops path (OPEN). | Decide channels, retry counts/backoff, escalation SLA/destination, mandatory recipient fallback. | Pilot/Production: mandatory notifications required; channels/SLA OPEN. | More channels improve reach but add cost/complexity and PII surface. |
| 9 | Emergency access | No automatic standing Platform Operator access. Emergency access is separate path only for critical security incidents with documented justification, customer notification, and mandatory post-incident review. **P6:** may be explicitly deferred/disabled for Pilot; not a Phase 1 blocker when disabled. | Enable only with approved workflow: eligibility, approval, scope, time limit, MFA, automatic expiry, notifications, post-incident review. | Approve eligible roles, approver policy, max duration/expiry, incident categories, notification timing/SLA before enabling. | Pilot: may remain disabled. Production: formal runbook/SLA required before enabling. | Fast response vs abuse/isolation risk. |
| 10 | Ordinary support access (approver RESOLVED) | Explicit approval from **Tenant Owner OR Tenant Admin** (RESOLVED). Purpose, scope, time limit, audit logging required. No standing access. **P6:** support-access feature may remain disabled in Pilot until complete workflow implemented. | Request/approve/deny/grant/start/end/revoke/expire events; scoped access; auditable actions. | Approve max scope/time limit defaults and action-log granularity before enabling. | Pilot: may remain disabled until workflow complete. Production: same or stricter. | Explicit approval protects tenant control but may slow support. |
| 11 | Audit export (permissions RESOLVED) | **Approved permissions:** Auditor permitted audit-evidence export within authorized scope; Tenant Owner full tenant export under explicit confirmation and audit. **P6:** implementation may be explicitly deferred/disabled for Pilot; not a Phase 1 blocker when disabled. | Do not expose undefined export paths; implement only approved scope after workflow/package approved. | Approve dataset boundaries, formats, confirmation/delivery workflow before enabling. | Pilot: may remain disabled. Production: per approved policy. | Scoped export supports compliance; undefined export paths increase leakage risk. |

## 3. Values still needing explicit Product Owner decision

- Retention durations (by audit class) and legal archival/purge process.
- Raw-identifier retention/deletion policy before Production (P5 safeguard).
- Legal-hold authority and workflow.
- Aggregation window size(s), failure threshold(s), lockout duration(s).
- Notification channels, retry counts/backoff, and escalation SLA/destination.
- Emergency access eligible roles/approver policy/max duration/expiry/incident categories/notification timing (only if enabling feature).
- Support-access max duration/scope defaults and action-log granularity (before enabling feature).
- Audit export dataset boundaries, formats, confirmation/delivery workflow (before enabling feature).
- Whether optional hash chaining/signature tamper evidence is required.
- Any future IP/UA collection mode/access/retention (default remains NOT COLLECTED).

## 4. Pilot vs Production separation

**Pilot (must satisfy approved principles):** mandatory MFA for Tenant Owner/Admin (D-02); separate failed-login events; no secrets/tokens/passwords/OTPs/recovery codes/cookies/authorization headers logged; P5 raw identifier+salted hash only with safeguards; IP/UA NOT COLLECTED by default; append-only audit controls; no tenant-role modify/delete; no automatic Platform Operator standing access; ordinary support access approver = Tenant Owner OR Tenant Admin (rule resolved) but feature may remain disabled until complete workflow implemented; emergency access may remain disabled; export permissions approved but export implementation may remain disabled; Tenant Owner/Admin notifications for required events; notification failures detected/handled and do not roll back/suppress audit events.

**Production (before go-live/production gate):** PO-approved retention/legal archival/purge; raw-identifier retention/deletion policy; legal-hold process; numeric thresholds/windows/lockout; notification channel/retry/escalation SLAs; emergency approver/max-duration/runbook if enabled; support-access granularity defaults if enabled; export formats/scope if enabled; any tamper-evidence requirement.

## 5. Recommendation for PO review

Review D-26 spec section-by-section and approve/reject/adjust remaining open items. Do **not** treat D-26 as fully approved until that review is explicitly recorded. P5/P6 approved corrections are already applied and must not be reopened.
