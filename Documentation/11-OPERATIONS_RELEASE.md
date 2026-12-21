# Operations, Environments & Release

## 1. Environments
- Local development with seeded synthetic data.
- Isolated automated test environment.
- Preview/review environment where available.
- Production.

Environment secrets are isolated. Production credentials must never be copied into local/test environments.

## 2. Database change policy
- Inspect current schema and migration history before any migration.
- Applied migrations are immutable.
- Reconcile local and remote history before deployment.
- Review SQL, RLS, triggers, views, functions, and storage policies.
- Take/verify recovery point for high-impact changes.
- Apply production migrations only with explicit approval for the specific high-impact/destructive operation.
- Verify schema and application behavior after migration.

## 3. Deployment sequence
1. Confirm approved commit and clean working tree.
2. Run lint, typecheck, unit, integration, build, security checks.
3. Review migration diff and deployment plan.
4. Deploy according to approved release method.
5. Verify deployed commit/build identity.
6. Run read-only smoke checks and safe synthetic workflow if approved.
7. Review logs/errors and record evidence.
8. Publish release notes and rollback/recovery status.

## 4. Backups and recovery
Define database backup frequency, retention, object storage backup, restore testing, RPO/RTO, and incident owner before production launch. A backup is not proven until a restore has been tested in an isolated environment.

## 5. Observability
Use structured logs, request IDs, error tracking, health checks, sync metrics, job status, and audit events. Redact secrets and tenant-sensitive payloads.

## 6. Incident response
Document severity, escalation, containment, evidence preservation, customer communication, recovery, and post-incident review. Cross-tenant exposure is a security incident.

## 7. Release checklist
- Approved scope and commit.
- All required gates passed.
- No open Critical/High defects.
- Migration and recovery reviewed.
- Tenant isolation verified.
- Storage permissions verified.
- Offline sync verified if included in release.
- Production smoke evidence recorded.
- Rollback/forward-fix decision documented.
