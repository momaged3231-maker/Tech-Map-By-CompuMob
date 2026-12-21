# Product Owner Review Response — Phase 0 Consolidation

**Date:** 2026-12-21
**Scope:** Consolidation of explicit Product Owner decisions (2026-12-21) into Decision Workshop artifacts. Documentation/decision-consolidation only. No source docs modified. No implementation.
**Status:** Phase 0 **NOT READY TO CLOSE**.

## 1. Explicitly recorded PO decisions/acknowledgements (2026-12-21)

| ID | Status | Summary |
|---|---|---|
| D-01 | APPROVED | Pilot users belong to one Tenant as a business policy; architecture must support future multi-tenant memberships; use `tenant_memberships`; use `UNIQUE(tenant_id, user_id)`; do not impose permanent global `UNIQUE(user_id)`. |
| D-02 | APPROVED WITH CONDITION | MFA mandatory from Pilot for Tenant Owner and Tenant Admin; managed auth provider such as Supabase Auth; exact provider selection remains subject to F-29 stack compatibility confirmation; unspecified session/recovery numeric policies remain OPEN for engineering specification. |
| D-03 | APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN | Six-role model and explicit permission boundaries recorded (Viewer, Auditor, Technician, Engineer, IT Manager, Tenant Admin, Tenant Owner; Platform Operator separate). Unlisted permissions remain OPEN. |
| D-15a | APPROVED as a Pilot business policy | Compu Mob Platform Operators alone provision tenants in Pilot; assign initial Tenant Owner; control suspend/reactivate/deactivate; no customer self-service; no permanent tenant purge. D-15b deferred. |
| D-22 | ACKNOWLEDGED | MVP makes no public API promise to customers; internal transport/implementation engineering-owned; clear internal contracts and server-side validation required; future public API requires separate decision. |
| D-24 | APPROVED | Adopt `PRD-<AREA>-<NNN>`; IDs stable when titles/locations change; maintain legacy-to-canonical mapping. |
| D-26 | Principles APPROVED; engineering specification PENDING PRODUCT OWNER REVIEW | Principles approved as provided; engineering spec created in `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md`; not fully approved. |

See `PRODUCT_OWNER_DECISION_REGISTER.md` and `ADR_PHASE0_APPROVED_DECISIONS.md` for authoritative records.

## 2. D-26 specification summary

Created `D26_SECURITY_AUDIT_ENGINEERING_SPEC.md` covering: event schema/required fields; unauthenticated actor attribution without tenant guessing; privacy/secret-redaction controls; retention/legal-hold/archive considerations; failed-login aggregation windows/thresholds (configurable, no numbers invented); notification delivery/retries/failures/escalation; emergency access eligibility/authorization/expiry/review workflow; support-access event granularity/auditable actions; audit immutability/privileged infrastructure controls.

**Unresolved values (OPEN):** retention durations, legal archival/purge process, legal-hold authority/workflow, raw identifier vs hashed-only policy, IP/user-agent storage/masking, aggregation window sizes and failure thresholds/lockout values, notification channels/retry counts/backoff/escalation SLA, emergency access max duration and approver policy, audit export formats/dataset scope.

## 3. Remaining unresolved decisions

- D-02 remainder: exact provider confirmation against F-29; session/recovery numeric policies; ordinary-user MFA.
- D-03 remainder: unlisted permissions (see register) must not be inferred.
- D-26 remainder: engineering spec review + all numeric/policy values above.
- D-04–D-13, D-16–D-21, D-23, D-25, D-27, D-28: OPEN/UNAPPROVED.
- D-14: OPEN (production-gate values undecided).
- D-15b: DEFERRED.

## 4. Decisions requiring Product Owner approval / acknowledgement

- **Approval needed:** D-26 engineering spec after review; D-02 numeric session/recovery policies; D-04–D-13, D-16–D-21, D-23, D-25, D-27, D-28; D-14 before production; any D-03 permission not explicitly listed.
- **Acknowledgement recorded:** D-22 no-public-API boundary.
- **Conditional approval recorded:** D-02 provider direction subject to F-29.

## 5. Engineering-owned decisions (bounded)

- Internal transport/DTO/validation/compatibility implementation details (D-22) within security/contract constraints.
- D-26 technical implementation details (schema mechanics, hash-chaining option, configurable thresholds/windows, notification plumbing) — but no PO policy/numeric values invented.
- D-24 mapping artifact maintenance; D-25 terminology addendum drafting (when approved).

## 6. Contradiction review results

| Check | Result |
|---|---|
| D-01 schema extensibility vs Pilot single-tenant policy | Consistent. Policy is Pilot-only; schema uses `tenant_memberships` + `UNIQUE(tenant_id,user_id)`; no permanent global `UNIQUE(user_id)`. |
| D-02 MFA policy vs D-03 RBAC | Consistent. MFA mandatory from Pilot for Tenant Owner and Tenant Admin (D-02). D-03 states mandatory MFA cannot be bypassed and Tenant Admin cannot bypass mandatory MFA. Ordinary-user MFA remains OPEN. |
| D-03 audit visibility vs D-26 immutability | Consistent. Auditor/Tenant Owner/Tenant Admin visibility as approved; no tenant role may modify/delete audit logs (D-03/D-26). |
| D-15a Platform Operator lifecycle vs D-28 onboarding | Consistent. D-15a gives Platform Operator provisioning/lifecycle/initial Owner assignment; D-28 in-tenant setup remains OPEN but must not conflict. |
| D-22 PO boundary vs internal engineering ownership | Consistent. PO acknowledged no public API promise; internal implementation engineering-owned. |
| D-24 canonical IDs vs existing document references | Mapping created, but original 16 source docs unchanged. **F-01 remains UNRESOLVED** until approved change control reconciles source refs. |
| D-26 support access vs tenant isolation | Consistent in principle. No automatic standing access; ordinary access requires explicit Tenant Owner/Admin approval, purpose, scope, time limit, audit logging; emergency access separate with justification/notification/review. Isolation-preserving implementation remains mandatory. |

## 7. New contradictions discovered

**None new.** Existing unresolved items preserved: F-01, F-04, F-13, F-23 (partially addressed), F-29.
