-- Back to the role-based rule. Factors themselves are untouched either way.
alter table users drop column if exists second_factor_enabled;
