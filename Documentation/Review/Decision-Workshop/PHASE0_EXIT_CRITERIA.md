# Phase 0 Exit Criteria

**Status:** NOT SATISFIED — Phase 0 remains OPEN (2026-12-21 consolidation).
**Date:** 2026-12-21

Phase 0 closes only when the criteria below are met. Until then, Phase 1 implementation must not begin.

## 1. Required approved decisions (minimum to exit Phase 0 / start Phase 1)

| Decision | Minimum approval required | 2026-12-21 status | Exit-criteria satisfied? |
|---|---|---|---|
| D-01 | Membership model approved (single vs multi-tenant user for Pilot) | APPROVED (Pilot policy; future-extensible schema required) | **Yes (decision)** |
| D-02 | Auth provider + baseline policy approved (session lifetime, recovery, device/session; MFA policy decided) | APPROVED with condition (MFA mandatory for Tenant Owner/Admin from Pilot; managed auth provider such as Supabase Auth directionally approved; exact provider subject to F-29; session/recovery numeric policies OPEN) | **Partial** |
| D-03 | Minimum role-permission matrix approved for MVP roles | APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN | **Yes (decision boundary)** / OPEN remainder for unlisted permissions |
| D-15a | Pilot tenant provisioning/lifecycle approved (operator-controlled recommended) | APPROVED as a Pilot business policy | **Yes (decision)** |
| D-24 | Canonical requirement ID scheme acknowledged/approved | APPROVED. F-01 mapping application is a separate unresolved documentation issue. | **Partial** (mapping artifact created; source reconciliation still pending approved change control) |
| D-26 | Auth/session audit event scope approved | APPROVED principles / ENGINEERING SPECIFIED pending PO review | **Partial** (spec not fully approved; numeric values OPEN) |
| D-22 | API contract boundary acknowledged (engineering-owned details) | ACKNOWLEDGED (no public API promise in MVP) | **Yes (acknowledgement)** |

**Phase 1 may not start:** D-02 and D-26 still have open remainder; D-24 has unresolved F-01 source reconciliation; overall Phase 0 exit criteria below are not satisfied.

## 2. Decisions that must be explicitly deferred (recorded, not silently open)

| Decision | Deferral note required | 2026-12-21 status |
|---|---|---|
| D-15b | Billing/subscription/quotas/pricing deferred for Pilot | DEFERRED |
| D-14 | Hosting region/RPO/RTO/SLOs deferred until pre-production (Phase 7) | OPEN (deferred in practice; no production-gate values approved) |
| D-04..D-13, D-16..D-20, D-28 | Deferred to their phase gates (not Phase 1 blockers) but tracked | OPEN / UNAPPROVED |

## 3. Required documentation updates (after approvals)

When a decision is approved, update/create (without modifying original 16 source docs unless a separate approved change-control process authorizes it):
- A decision record/ADR addendum in `Documentation/Review/` or `Documentation/` change-controlled area. **DONE** (`ADR_PHASE0_APPROVED_DECISIONS.md`, `PRODUCT_OWNER_DECISION_REGISTER.md`).
- Update `OPEN_DECISIONS_REGISTER.md` status (new revision file or change-controlled copy). **NOT DONE** (original review artifact not revised; consolidation recorded in workshop artifacts).
- Mapping table for D-24 (requirement IDs). **DONE** (`D24_REQUIREMENT_ID_MAPPING.md`).
- Terminology addendum for D-25. **NOT DONE** (D-25 OPEN).
- Accepted Phase 1 scope statement. **NOT DONE**.

## 4. Contradictions that must remain explicitly tracked

- **F-01** requirement ID mismatch — **UNRESOLVED**. D-24 approved and mapping created, but original 16 source docs unchanged; reconciliation requires approved change control.
- **F-04** baseline-status / draft-status contradiction — **UNRESOLVED**. PO must confirm pack authority/status.
- **F-13** MVP reports vs templates/formats OPEN — **UNRESOLVED** until D-13 approved.
- **F-23 (GAP)** tenant creation flow missing — **PARTIALLY ADDRESSED**. D-15a approved (operator provisioning + initial Owner assignment), but D-28 onboarding details remain OPEN.
- **F-29 (GAP)** technology baseline unverifiable, no repository baseline confirmed — **UNRESOLVED**. D-02 provider direction is conditional on F-29 stack compatibility confirmation.

## 5. Phase 1 readiness gates (all must be true before coding)

- [x] D-01 approved.
- [x] D-15a approved (Pilot business policy) / D-15b deferred.
- [x] D-03 APPROVED for explicitly reviewed permissions only; unspecified permissions remain OPEN (boundaries recorded; unlisted permissions remain OPEN).
- [x] D-22 acknowledged.
- [x] D-24 approved and mapping artifact created.
- [ ] D-02 fully unblocked (exact provider confirmed against F-29; session/recovery numeric policies specified).
- [ ] D-26 engineering specification reviewed/approved as needed (principles approved; spec pending PO review; numeric retention/thresholds/notification values OPEN).
- [ ] Stack/runtime/hosting target confirmed (resolves F-29 planning gap).
- [ ] Repository baseline exists (or is created as a separate approved step) with no secrets.
- [ ] Tenant isolation test strategy approved (DB RLS + API + storage).
- [ ] Permission matrix translated into testable rules (including D-03 open clarifications).
- [ ] Audit event catalog approved for implementation (D-26 spec reviewed).
- [ ] Migration policy confirmed (immutable applied migrations, no destructive prod ops).
- [ ] Isolated dev/test environment available; no production data used.
- [ ] Phase 1 vertical slice plan written (identity/tenancy/membership/RBAC/RLS/audit/storage).
- [ ] D-25 terminology addendum / D-23 acceptance-criteria template acknowledged as needed.
- [ ] D-28 onboarding flow minimum defined.

## 6. Phase 1 exit gate reminder (from source docs)

Phase 1 (Foundation) is complete only when (09-TEST_STRATEGY.md §3, 10-DELIVERY_ROADMAP.md): auth/session lifecycle passes; tenant membership enforcement passes; cross-tenant negative tests pass at DB and API layers; RLS policy verified on real PostgreSQL/Supabase; privileged RPC/view review done; storage isolation passes; audit event creation + immutability controls pass; migration reconciliation passes; build/type/lint and critical automated tests pass.

## 7. Non-negotiable guardrails

- No application code/schema/migration/package/deploy started before Phase 0 exit.
- No PO decision marked approved without explicit PO instruction.
- No weakening of tenant isolation, authorization, auditability, offline data isolation, or data integrity.
- MVP/future roadmap separation preserved (ADR-0009, 10-DELIVERY_ROADMAP.md).
- No invented business targets or security policies.
- Stop and ask for approval before material tenancy/auth/permission/production-schema changes (13-AGENT_PLAYBOOK.md).

## 8. Phase 0 closure verdict

**Verdict: NOT READY TO CLOSE.**

Evidence: D-02 conditional/open remainder (F-29 provider confirmation, session/recovery numeric policies), D-26 spec pending PO review and numeric values OPEN, D-28 onboarding OPEN, F-01/F-04/F-13/F-29 unresolved, F-23 only partially addressed, Phase 1 readiness gates not fully satisfied, no accepted Phase 1 scope statement, no terminology/acceptance-criteria acknowledgement artifacts. See `PHASE0_CLOSURE_READINESS_REPORT.md`.
