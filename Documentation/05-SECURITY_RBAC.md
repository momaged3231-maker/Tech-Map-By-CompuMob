# Security, Tenancy & RBAC

## 1. Security objectives
Confidentiality between tenants, least-privilege access within a tenant, integrity of infrastructure records, accountable changes, and safe operation of offline and future collector capabilities.

## 2. Authentication and session
- Use a supported, maintained authentication mechanism.
- Session validation and revocation must be server-enforced.
- Protect against session fixation, CSRF where cookie-based, XSS, brute force, and credential stuffing.
- Do not store session secrets or device credentials in localStorage/IndexedDB.
- Define account recovery, MFA policy, session lifetime, and device/session management before production.
  The second factor is a **per-account switch, off by default** (ADR-0035, product owner's
  decision of 2026-12-31): no role is asked for an authenticator unless that person turns it on
  for themselves in Members. Stored factors and the enrolment and challenge endpoints are kept;
  with the switch off they are simply not challenged.

## 3. Tenant isolation
- Tenant context comes from a validated membership.
- All tenant-owned tables require tenant-aware access controls.
- PostgreSQL RLS is defense in depth, not a substitute for correct server authorization.
- Never expose privileged service credentials to the client.
- Views, RPCs, storage policies, exports, search, background jobs, and realtime subscriptions must be included in isolation testing.
- Test direct API access, guessed IDs, nested relations, and storage object paths across tenants.

## 4. RBAC baseline
Proposed baseline roles; final permissions must be approved in a permission matrix:
- **Tenant Owner:** full tenant administration and ownership-sensitive actions.
- **Tenant Admin:** member/configuration administration within delegated scope.
- **IT Manager:** manage customers/projects/sites/assets/networks/operations.
- **Engineer:** create and update assigned infrastructure documentation.
- **Technician:** field updates and assigned work orders, limited administrative access.
- **Viewer/Auditor:** read-only access to permitted resources and audit views.

Platform operator privileges are separate from tenant roles and must not imply unrestricted access to customer content by default.

## 5. Authorization matrix principles
- Deny by default.
- Check tenant membership and resource scope on every server operation.
- Validate action permission and object relationship, not just role label.
- Prevent privilege escalation through self-role updates, invitation acceptance, ownership transfer, or manipulated tenant IDs.
- Sensitive exports and attachment downloads require authorization checks.

## 6. Audit
Record actor, tenant, action, target type/ID, timestamp, outcome, request/correlation ID, and safe before/after metadata where appropriate. Never log passwords, tokens, secrets, or full sensitive payloads. Audit records must not be editable by ordinary tenant roles.

## 7. Files and storage
Private buckets by default. Use short-lived authorized access or server-mediated downloads. Validate file type, size, filename, content where feasible, and malware scanning strategy. Prevent path traversal and cross-tenant object access.

## 8. Threat model minimum
Threats include cross-tenant IDOR, privilege escalation, leaked service key, insecure RPC/view, malicious upload, XSS in notes/drawings, CSRF, replay/duplicate sync, offline device sharing, collector impersonation, poisoned discovery data, and sensitive log leakage.

## 9. Security release gates
- Automated cross-tenant negative tests for every resource family.
- RLS and API authorization tests on real PostgreSQL/Supabase.
- Storage isolation tests.
- Privileged function review.
- Dependency and secret scanning.
- No unresolved Critical/High security finding at release.
- Explicit approval for production security model changes and destructive data operations.
