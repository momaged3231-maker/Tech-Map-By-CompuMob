# Supabase Infrastructure (Canonical Source)

- `migrations/` — **canonical executable SQL** for schema, RLS policies, and grants (versioned, reviewed). This is the single source of truth; dashboard-only policy edits are prohibited.
- `seed/` — dev/test synthetic seed only (no production data).
- `tests/` — SQL/RLS assertions where adopted.

Batch 1 creates **no migrations** (health-only foundation; no DB schema yet).
Gate 2 (PostgreSQL role/RLS proof) must pass with real tests before any tenant
schema is claimed verified. See architecture proposal §8.2:
`set_config('request.jwt.claims', ..., true)` + `SET LOCAL ROLE authenticated`,
least-privilege `NOBYPASSRLS` login role, pool-isolation tests.
