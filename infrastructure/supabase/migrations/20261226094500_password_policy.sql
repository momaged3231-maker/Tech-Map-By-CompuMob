-- Password policy: every account has to set a password the product itself checked.
--
-- Why a version and not a flag on the password: the password lives in the identity
-- provider, hashed, and this API cannot read it. So the product cannot judge the
-- password a person already has. What it can do is require that a password was set
-- through the product's own change flow, where the rule is applied, and record that
-- as a policy version. A row at version 0 means "never checked here", and the app
-- sends that person to the change screen before anything else.
--
-- Raising the version later re-asks everyone without a data migration.

alter table users
  add column password_policy_version integer not null default 0
    check (password_policy_version >= 0),
  add column password_changed_at timestamptz;

comment on column users.password_policy_version is
  'The password policy version the person last satisfied by setting a password in the app. 0 means never checked here.';
comment on column users.password_changed_at is
  'When the person last set their password through the app.';
