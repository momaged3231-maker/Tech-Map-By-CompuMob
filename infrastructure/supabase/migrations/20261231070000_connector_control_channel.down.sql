drop policy if exists connector_releases_insert_tenant on connector_releases;
drop policy if exists connector_releases_select_authenticated on connector_releases;
drop policy if exists connector_reports_insert_tenant on connector_reports;
drop policy if exists connector_reports_select_tenant on connector_reports;
drop policy if exists connector_commands_update_tenant on connector_commands;
drop policy if exists connector_commands_insert_tenant on connector_commands;
drop policy if exists connector_commands_select_tenant on connector_commands;

drop policy if exists connector_command_keys_insert_tenant on connector_command_keys;
drop policy if exists connector_command_keys_select_tenant on connector_command_keys;

drop table if exists connector_releases;
drop table if exists connector_reports;
drop table if exists connector_commands;
drop table if exists connector_command_keys;
