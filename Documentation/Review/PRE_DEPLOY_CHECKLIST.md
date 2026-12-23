# Pre-deploy checklist

For the first real deployment of TechMap v1. Everything here was true of the code at
the end of phase 2; the items marked **must** are the ones that would hurt a user if
they were missed.

## 1. Migrations, in order

Run with the runner (`npm run db:migrate`) as `techmap_api` where it can, and in the
SQL editor as the database owner where noted. All eight are applied in version
order; the runner records a checksum for each and `npm run db:verify` fails if any
file and row disagree.

| # | Version | What it does | Needs the owner role |
|---|---|---|---|
| 1 | 20261222110256 | API database role | yes |
| 2 | 20261223090000 | identity, tenancy, membership foundation | no |
| 3 | 20261223100000 | tighten grants, close `schema_migrations` | yes |
| 4 | 20261223110000 | membership self-read policy | yes |
| 5 | 20261223120000 | customers, sites, audit events | no |
| 6 | 20261223130000 | projects, project_sites, locations | no |
| 7 | 20261223140000 | manufacturers, device models, assets, interfaces, addresses | no |
| 8 | 20261223150000 | documents, document links, diagrams, nodes, edges | no |
| 9 | 20261223160000 | networks, segments, VLANs, connections, endpoints | no |
| 10 | 20261223170000 | invitations, membership acceptance function, `archived_at` | yes |
| 11 | 20261223180000 | the `asset-documents` bucket (policies are a dashboard step, below) | yes |

Migrations 1, 3, 4, 10 and 11 need ownership the runner's role does not have (a
role, grants, policies, a definer function, and the `storage` schema), so run those
in the SQL editor. For the bucket there is a ready-made script:
`infrastructure/supabase/scripts/storage-bucket.editor.sql`, which prints a PASS or
FAIL line per check and a rolled-back probe.

**Then one manual step that no SQL connection can do.** The two policies on
`storage.objects` must be created through the dashboard's storage policy editor,
from `infrastructure/supabase/scripts/storage-policies.dashboard.sql`. `storage.objects`
is owned by `supabase_storage_admin`, so the SQL editor, running as `postgres`, fails
with 42501 "must be owner of table objects" and rolls back. Until the policies exist,
every client upload and download is denied. `db:verify` fails if either is missing.

The API's constants are the source of truth for the upload limits:
`DOCUMENT_MAX_BYTES` (26214400, which is 25 MiB, not 25 MB) and
`DOCUMENT_ALLOWED_MIME_TYPES` in `packages/contracts`. The bucket in migration 11
must list exactly those values; the migration suite compares the two and fails if
they drift.

## 2. Environment variables

**apps/api** (server only, never exposed to a browser)

| Variable | Must | Notes |
|---|---|---|
| `DATABASE_URL` | must | Supabase pooler, transaction mode, as `techmap_api` |
| `DATABASE_SSL` | must | `require` for the pooler; `disable` only for a local server |
| `SUPABASE_URL` | must | used to verify tokens and to reach storage |
| `SUPABASE_PUBLISHABLE_KEY` | must | token verification |
| `SUPABASE_SERVICE_ROLE_KEY` | must for uploads | read only by the storage adapter; uploads answer 503 without it |
| `CORS_ORIGINS` | must | the web origin, comma separated |
| `NODE_ENV` | must | `production` |
| `API_PORT` | optional | defaults to 3001 |
| `DOCUMENT_MAX_BYTES` | should | set at or below the bucket's own limit |
| `DOCUMENT_ALLOWED_MIME_TYPES` | should | subset of what the bucket allows |

**apps/web** (server side of the BFF)

| Variable | Must | Notes |
|---|---|---|
| `API_BASE_URL` | must | the API origin, used by the BFF route handlers |
| `SUPABASE_URL` | must | BFF auth |
| `SUPABASE_PUBLISHABLE_KEY` | must | BFF auth, server side only |
| `NEXT_PUBLIC_API_BASE_URL` | must | inlined at build time; without it the client shows a configuration error instead of calling localhost |
| `BFF_ALLOWED_ORIGINS` | optional | extra origins for the CSRF check |

**Migration runner**: `DATABASE_URL`, `DATABASE_SSL`.

## 3. Must be true before the first real user

1. **`npm run db:verify` is green.** It checks that every migration on disk is applied
   with a matching checksum, that all twenty-six tables exist with RLS on and at least
   one policy, that `anon` and `authenticated` hold no DELETE, TRUNCATE, TRIGGER or
   REFERENCES, and that a cross-tenant insert is refused.
2. **The `asset-documents` bucket exists and matches the API, and both storage
   policies exist.** `db:verify` checks the bucket's privacy, size limit and MIME list
   against the API's constants, and fails if either policy is missing. Run it with an
   owner connection to see the bucket checks; as `techmap_api` it says it cannot read
   `storage.buckets` and still checks the policies. `GET /api/v1/documents/storage-policy`
   prints what the API is enforcing.
3. **At least one active owner exists, with a verified TOTP factor.** Privileged roles
   require `aal2`; an owner without MFA can sign in but cannot administer anything.
4. **`NEXT_PUBLIC_API_BASE_URL` is set in the web project before the build.** It is
   inlined at build time, and the fallback is a configuration error, not localhost.
5. **The service-role key exists only in the API project.** Never in the web project,
   never as a `NEXT_PUBLIC_` variable.
6. **Migrations 3, 4 and 10 were run as the owner**, so the grants and the acceptance
   function are in place. `db:verify` fails if a grant is wrong, but it cannot tell you
   which role ran the migration.
7. **The seed/demo data is not present in production.** The demo tenant from the
   earlier script is for the test project only.

## 4. Known gaps after phase 2

These are real and were reported slice by slice; none of them is a deploy blocker for
a small pilot, and each needs a decision rather than more code.

- Offline PWA, outbox and idempotency (PRD-OFF-001 to 007): nothing is built.
- Work orders and maintenance records (PRD-OPS-001, 002): no tables; the state model
  is an open decision.
- Reports and exports (PRD-RPT-001, 002): formats are OPEN in the PRD.
- Search and pagination: every list endpoint returns the whole table.
- Asset category and custom attributes (PRD-AST-005).
- Ordinary-user MFA policy (ADR-P0-002 remainder).
- Invitation emails are not sent; the invitee is told out of band.
- No end-to-end test against a real Postgres, no backup or restore drill, no rate
  limiting on the upload endpoint.
