drop policy if exists connector_releases_insert_tenant on connector_releases;
drop policy if exists connector_releases_select_authenticated on connector_releases;
drop policy if exists connector_reports_insert_tenant on connector_reports;
drop policy if exists connector_reports_select_tenant on connector_reports;
drop policy if exists connector_commands_update_tenant on connector_commands;
drop policy if exists connector_commands_insert_tenant on connector_commands;
drop policy if exists connector_commands_select_tenant on connector_commands;

drop table if exists connector_releases;
drop table if exists connector_reports;
drop table if exists connector_commands;

alter table connector_tokens
  drop column if exists command_signing_key_sealed,
  drop column if exists command_signing_key;
