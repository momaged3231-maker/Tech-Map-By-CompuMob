# Test Strategy & Quality Gates

## 1. Testing pyramid
- Unit: domain rules, validators, parsers, pure functions.
- Integration: database constraints, RLS, API authorization, storage.
- Component/UI: forms, states, accessibility, permission-driven behavior.
- E2E: complete user journeys through browser and real test backend.
- Security: tenant isolation, IDOR, privilege escalation, file access, session behavior.
- Offline: durable queue, retries, conflicts, account switching.
- Release smoke: deployed environment, migrations, auth, core CRUD, storage, audit.

## 2. Environment rules
Use isolated test projects/databases and synthetic data. Never use production customer data for tests. Never run destructive tests against production. Production verification is read-only unless a specifically approved operation is required.

## 3. Foundation gate
Must pass:
- Auth/session lifecycle.
- Tenant membership enforcement.
- Cross-tenant negative tests at database and API layers.
- RLS policy verification on real PostgreSQL/Supabase.
- Privileged RPC/view review.
- Storage isolation.
- Audit event creation and immutability controls.
- Migration reconciliation.
- Build/type/lint and critical automated tests.

## 4. Module gate
For each module:
- Requirement IDs mapped to tests.
- Happy path and validation path.
- Permission-denied path.
- Cross-tenant negative path.
- Persistence verified after reload.
- Audit verified for important mutations.
- UI empty/error/loading states.
- No unresolved critical defect.

## 5. Offline gate
Test durable outbox, idempotent retry, partial batch responses, dependency ordering, conflict resolution, session expiry, account switching, and local data isolation.

## 6. Evidence
Every test report includes commit SHA, environment, command, timestamp, result, test count, logs/artifacts, and known limitations. A green build alone is not a release gate.

## 7. Defect severity
- Critical: tenant data exposure, privilege escalation, irreversible corruption, production outage.
- High: core workflow blocked, data loss, sync duplication, major authorization bypass.
- Medium: degraded workflow with workaround.
- Low: cosmetic or minor usability issue.

No Critical/High issue may be waived silently.
