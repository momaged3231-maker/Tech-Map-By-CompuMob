-- Removing this table removes every stored device credential with it, which is the
-- intended effect of the rollback: the secrets have nowhere else to live.

drop table if exists asset_credentials;
