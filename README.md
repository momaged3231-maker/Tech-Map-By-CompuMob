# TechMap by Compu Mob

Multi-app monorepo (approved 2026-12-22 — see ADR-P0-009):
`apps/web` (Next.js + TypeScript), `apps/api` (independent NestJS + TypeScript
REST API, modular monolith, Strict Clean Architecture), shared `packages/*`,
Supabase PostgreSQL/Auth/Storage infrastructure under `infrastructure/supabase/`.

## Run (local development)

Prerequisites: Node.js >= 20, npm. No secrets required for Batch 1 health foundation.

```bash
npm ci                 # clean first run (or: npm install)

# Terminal 1 — API (standalone). Builds shared packages first, automatically:
npm run dev:api        # http://localhost:3001/api/v1/health · docs: /api/docs

# Terminal 2 — Web. Builds shared packages first, automatically:
npm run dev:web        # http://localhost:3000 (set API_BASE_URL if API port differs)

# Production builds (also build shared packages first, automatically):
npm run build:api
npm run build:web
```

## Verify

```bash
npm run typecheck
npm run lint
npm test
npm run test:api:e2e
npm run build
npm run test:integration:web-api
```

## Health endpoints

- `GET /api/v1/health` — readiness. Runs every registered dependency check and
  reports `checks` (empty until a dependency is registered) plus `uptimeSeconds`.
  Status is `degraded` when any check is down.
- `GET /api/v1/health/live` — liveness. The process is up and serving.

Every response carries `meta.requestId`; the same value is echoed in the
`x-request-id` response header and propagated when a client supplies one.

## Authentication (BFF)

The browser never holds a Supabase key and never persists a token. The Next.js BFF
(`apps/web/app/auth/*`) signs in server-side, returns the access token to browser
memory and keeps the refresh token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie
scoped to `/auth` with an 8 hour lifetime (D-02). The API verifies the Bearer token
against the project JWKS and resolves memberships from the database; Tenant Owner and
Tenant Admin require `aal2` (`MFA_REQUIRED` otherwise).

Endpoints: `POST /auth/signup`, `/auth/login`, `/auth/token`, `/auth/logout`,
`/auth/mfa/enroll`, `/auth/mfa/verify`. All of them require the `x-techmap-bff: 1`
header and a same-origin `Origin`.

Live check against a real project (opt-in, skipped without secrets):
`TEST_VERIFIED_EMAIL=... TEST_VERIFIED_PASSWORD=... SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... npm run test:auth:live`

## Database

The schema lives in `infrastructure/supabase/migrations` as numbered SQL, each with
a `.down.sql` rollback. The runner owns transaction control, so migrations must not
contain `BEGIN`/`COMMIT`. Commands need `DATABASE_URL`:

```bash
npm run db:status     # applied and pending
npm run db:migrate    # apply pending in order (add --dry-run to preview)
npm run db:rollback   # roll back the latest, or --to <version>
npm run db:baseline   # record files as applied without executing
```

`/api/v1/health` reports the Postgres readiness check only when `DATABASE_URL` is
configured; otherwise `checks` is empty and the API runs without a database.

## Boundaries

- Web never accesses PostgreSQL directly and holds no service-role key.
- API owns authorization/tenant context/audit (future modules); Batch 1 has **no business modules, no auth, no DB schema** — health endpoint only. Do not present Batch 1 as production-ready auth/RLS.
- Worker/Collector/offline sync are deferred (see architecture proposal gates).
- Copy `.env.example` to local env files; never commit secrets.
- Dependency note: root `overrides.postcss = ^8.5.23` forces the PostCSS copy
  used by Next.js 15.5.31 (which pins vulnerable 8.4.31) to a fixed 8.5.x.
  Verified by production `npm audit` (0 findings) and a green `next build`.
  Revisit when Next.js is upgraded past the major boundary that fixes this upstream.
