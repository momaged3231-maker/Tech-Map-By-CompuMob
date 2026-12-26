alter table users
  drop column if exists password_changed_at,
  drop column if exists password_policy_version;
