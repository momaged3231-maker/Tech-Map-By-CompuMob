-- Refuse to go back while a device order is still queued: the old constraint would reject the row.
delete from connector_commands where kind in ('device_rename', 'device_wifi');

do $$
declare constraint_name text;
begin
  for constraint_name in
    select conname from pg_constraint
     where conrelid = 'connector_commands'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table connector_commands drop constraint %I', constraint_name);
  end loop;
end;
$$;

alter table connector_commands
  add constraint connector_commands_kind_check
  check (kind in ('scan', 'report', 'restart', 'update'));
