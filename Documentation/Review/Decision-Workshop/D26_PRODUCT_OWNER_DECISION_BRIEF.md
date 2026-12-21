# D-26 Product Owner Decision Brief

**Date:** 2026-12-21
**Status:** Decision brief only. D-26 is **Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW**. This brief does not approve D-26.
**Source:** `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md` (read-only source for this brief; not rewritten).

## 1. How to read this brief

- **Previously approved PO principle (2026-12-21):** already decided by Product Owner. Not reopened here.
- **Engineering recommendation (pending PO review):** proposed implementation/spec detail. Requires PO review; not approved.
- **PO decision needed:** explicit value/policy choice still required from Product Owner.

## 2. Proposed rules / decision points

| # | Topic | Previously approved PO principle | Engineering recommendation (pending review) | PO decision needed | Pilot vs Production | Security/operational trade-off |
|---|---|---|---|---|---|---|
| 1 | Failed-login event model | Each failed login attempt is a separate event, with windowed aggregation for attack detection. Never log passwords/tokens/secrets. | Emit one audit event per failed attempt; also maintain aggregation counters keyed by subject fingerprint and, where safely available, IP hash/tenant/auth route; emit threshold-exceeded event when crossed; do not suppress individual events. | Approve aggregation model details; approve threshold/window values (none set). | Pilot: must record separate failure events and support aggregation. Production: tuned thresholds/alerting required. | Separate events improve forensics/compliance but increase volume; aggregation enables detection but can hide patterns if individual events suppressed (spec forbids suppression). |
| 2 | Login-failure thresholds/windows | Windowed aggregation for attack detection (principle). | Configurable `WINDOW_MINUTES`, `FAILURE_THRESHOLD`, `LOCKOUT_DURATION_MINUTES` (no values). | Set numeric threshold/window/lockout values. | Pilot: safe defaults may be proposed for review, but no value approved. Production: required before exposure. | Low thresholds reduce abuse but increase lockout/support load; high thresholds reduce friction but increase credential-stuffing risk. |
| 3 | Unauthenticated actor attribution | (Not explicitly detailed by PO beyond principles.) | `actor_type=unauthenticated`, `actor_user_id=null`, `actor_membership_id=null`; `tenant_id` only when safely resolved from validated non-secret trusted context; never infer tenant from input/email domain guesses; use subject fingerprint hash. | Approve raw identifier vs hashed-only for unauthenticated subject fingerprint. | Pilot: no tenant guessing; no secrets. Production: same, plus retention/privacy compliance. | Hashed-only improves privacy but makes manual support correlation harder; raw identifier aids investigation but increases PII exposure. |
| 4 | Secret/redaction controls | Never log passwords, tokens, or secrets. | Absolute denylist for passwords/hashes/OTPs/MFA secrets/recovery codes/tokens/cookies/authorization headers/reset tokens/full auth bodies; allowlist metadata keys per event type. | Confirm any additional sensitive fields beyond approved list. | Pilot and Production: mandatory. | Strict redaction protects security but can reduce debugging detail; metadata allowlist reduces leakage risk. |
| 5 | IP/User-Agent privacy | (Not explicitly decided.) | Treat source IP and user agent as restricted; support masking/truncation/pseudonymization by policy. | Decide store raw vs masked/truncated/hashed; decide retention/access. | Pilot: minimum necessary. Production: legal/privacy review required. | Raw IP/UA aids forensics and fraud detection; increases privacy/compliance burden and insider-access risk. |
| 6 | Audit schema / immutability | Audit events are append-only and cannot be modified/deleted by tenant roles. | Required fields (`event_id`, `event_type`, timestamps, actor/tenant/target/outcome/correlation/metadata etc.); DB revoke UPDATE/DELETE for tenant-facing roles; INSERT only via controlled service path; no API update/delete; optional hash chaining/signature (OPEN). | Approve whether hash chaining/signature is required. | Pilot: append-only + no tenant modify/delete mandatory. Production: stronger tamper evidence may be required. | Hash chaining adds tamper evidence but operational complexity; DB-only controls are simpler but rely on infra discipline. |
| 7 | Retention and legal hold | Exact retention periods and legal archival/purge processes remain open until specified before Production. | Retention classes (`security_audit`, `support_access_audit`, `tenant_lifecycle_audit`); legal hold prevents purge; restore does not permit selective audit-row deletion; export actions audited. | Set retention durations, archival location, purge process, legal-hold authority/workflow. | Pilot: minimum operational retention decided internally only if PO approves; no production legal policy implied. Production: must be specified before Production. | Longer retention improves investigations/compliance but increases cost/privacy exposure; short retention reduces exposure but may fail legal/forensic needs. |
| 8 | Notification delivery/failure handling | Tenant Owner and Tenant Admin must be notified of ordinary/emergency support access, ownership transfers, sensitive role/permission changes, and tenant lifecycle changes. Notifications do not replace audit events. | Notification records with status/attempts/errors; configurable retries/backoff; on failure mark failed, create operational alert/audit event, do not roll back audit event; escalate to ops queue; emergency uses highest-priority path. | Decide channels, retry counts/backoff, escalation SLA/destination, mandatory recipient fallback. | Pilot: in-app minimum may be acceptable if PO approves; email/SMS etc. OPEN. Production: reliable delivery and escalation required. | More channels improve reach but add cost/complexity and PII surface; retries improve delivery but can delay failure visibility. |
| 9 | Emergency access eligibility/duration | Platform Operators have no automatic standing access to tenant data. Emergency access is a separate path only for critical security incidents, with documented justification, customer notification, and mandatory post-incident review. | Named operator roles (OPEN); break-glass request requires incident ticket, reason, scope, requester, approver (OPEN), start/end; MFA required; automatic expiry/revocation; mandatory post-incident review record. | Approve eligible roles, approver policy, max duration/expiry, incident categories, customer-notification SLA. | Pilot: emergency path may be tightly limited/manual but must follow principles. Production: formal runbook/SLA required. | Fast emergency access reduces outage/security-response time; weak controls create abuse risk and tenant-isolation breach. |
| 10 | Ordinary support access authorization | Ordinary support access requires explicit Tenant Owner or Tenant Admin approval, purpose, scope, time limit, and audit logging. | Request/approve/deny/grant/start/end/revoke/expire events; scoped access; auditable actions during access. | Approve who can be approver (Owner/Admin/both), max scope/time limit defaults, allowed support actions. | Pilot: mandatory for all ordinary support access. Production: same or stricter. | Explicit approval protects tenant control but may slow support; broader scopes speed support but increase exposure. |
| 11 | Support access audit granularity | (Principle requires audit logging.) | Minimum event granularity: requested/approved/denied/granted/session started/ended/action/revoked/expired/emergency granted/review completed; action-level logging for sensitive reads/exports/config/membership/data correction/write actions. | Approve minimum action-level granularity and whether every read is logged vs high-risk actions only. | Pilot: minimum session + privileged actions. Production: may require fuller granularity. | Full action logging gives strongest evidence but high volume/cost/privacy noise; coarse logging misses misuse details. |

## 3. Values still needing explicit Product Owner decision

- Retention durations (by audit class) and legal archival/purge process.
- Legal-hold authority and workflow.
- Raw identifier vs hashed-only for unauthenticated subject fingerprint.
- Source IP storage mode (raw/masked/truncated/hashed/none) and access policy.
- User-agent storage mode and truncation.
- Aggregation window size(s), failure threshold(s), lockout duration(s).
- Notification channels (in-app/email/other).
- Notification retry count/backoff and escalation SLA/destination.
- Emergency access eligible roles and approver policy.
- Emergency access max duration/auto-expiry rule.
- Emergency incident categories qualifying for break-glass.
- Customer notification timing/SLA for emergency access.
- Support-access approver rules (Tenant Owner only or Owner/Admin).
- Support-access max duration/scope defaults.
- Support-access action-log granularity (all reads vs high-risk actions).
- Audit export formats and exact dataset scope (also linked to D-03/D-13).
- Whether optional hash chaining/signature tamper evidence is required.

## 4. Pilot vs Production separation

**Pilot (must satisfy approved principles):** mandatory MFA for Tenant Owner/Admin (D-02); separate failed-login events; no secrets/tokens/passwords logged; append-only audit; no tenant-role modify/delete; no automatic Platform Operator standing access; ordinary support access requires explicit Owner/Admin approval + purpose/scope/time limit/audit; emergency access only for critical security incidents with justification/customer notification/mandatory post-incident review; Tenant Owner/Admin notifications for required events; notifications do not replace audit.

**Production (before go-live/production gate):** PO-approved retention/legal archival/purge; legal-hold process; privacy decisions for identifiers/IP/UA; numeric thresholds/windows/lockout; notification channel/retry/escalation SLAs; emergency approver/max-duration/runbook; support-access granularity defaults; export formats/scope; any tamper-evidence requirement.

## 5. Recommendation for PO review

Review D-26 spec section-by-section and approve/reject/adjust: schema minimums, attribution rule, redaction, retention/legal hold, threshold model, notification failure handling, emergency access workflow, and support-access granularity. Do **not** treat D-26 as fully approved until that review is explicitly recorded.
