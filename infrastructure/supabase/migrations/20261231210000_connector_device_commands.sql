-- Two more things the server may ask a connector to do: rename a device on the site's router,
-- and change a wireless network's name and key.
--
-- The queue is the same queue, deliberately: one signed order channel, one delivery and result
-- path, one expiry. What is new is only what a `device_wifi` order carries - and that payload
-- holds the new Wi-Fi key, which is a secret in transit. It is not stored anywhere else, and the
-- order expires on its own; the connector reports the outcome and the row keeps the result, not
-- the key.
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
  check (kind in ('scan', 'report', 'restart', 'update', 'device_rename', 'device_wifi'));

comment on column connector_commands.payload is
  'The signed order text. For device_wifi it carries the new Wi-Fi key until the order expires; nothing else stores it.';
