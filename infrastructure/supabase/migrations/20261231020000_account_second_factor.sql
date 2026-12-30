-- Second factor, per account and off by default.
--
-- Replaces the role-based rule (ADR-P0-002 / D-02: Tenant Owner and Tenant Admin must
-- present a second factor) with a setting the person owns. The product owner asked on
-- 2026-12-31 for a switch on the account itself: nobody is challenged until they turn it
-- on, and turning it on makes the next sign-in ask for the code. ADR-0035.
--
-- Nothing is destroyed: an existing factor stays in the identity provider, and this column
-- only decides whether the API asks for it.
--
-- Transaction control is owned by the runner: this file must not contain BEGIN/COMMIT.

alter table users
  add column second_factor_enabled boolean not null default false;

comment on column users.second_factor_enabled is
  'The person turned their own second factor on. Off for everyone by default, including accounts that already enrolled one (ADR-0035).';
