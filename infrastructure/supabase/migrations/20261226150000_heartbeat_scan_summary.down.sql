alter table connector_heartbeats
  drop column if exists devices_identified,
  drop column if exists last_run_key;
