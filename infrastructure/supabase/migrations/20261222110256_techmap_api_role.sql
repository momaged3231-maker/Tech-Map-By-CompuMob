-- TechMap API login role (Batch 2 environment preparation).
-- Reproducible + idempotent: safe to apply when the role already exists
-- (it was first created ad-hoc via SQL during environment inventory;
-- this migration records that state in migration history).
-- No application tables, policies, passwords, or ownership are created here.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'techmap_api') THEN
    CREATE ROLE techmap_api LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

-- Approved downgrade pattern: techmap_api may assume `authenticated` only.
GRANT authenticated TO techmap_api;
