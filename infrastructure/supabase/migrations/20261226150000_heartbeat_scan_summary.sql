-- A heartbeat that answers "is it scanning, and is it finding anything".
--
-- Until now the heartbeat carried the agent's state and its spool, so the only way to know
-- whether a connector was scanning was to wait for a discovery run to arrive. When one did not
-- arrive for fourteen hours, nothing on the server could tell a machine that was scanning and
-- finding nothing from a machine that had stopped - and the heartbeat it did send said "error"
-- with no reason attached.
--
-- These two columns are the last completed scan's key and how many devices it identified.
-- Both are nullable, because a machine that has never scanned has neither, and "no scan yet"
-- is a different fact from "a scan that found nothing".

alter table connector_heartbeats
  add column if not exists last_run_key text,
  add column if not exists devices_identified int
    check (devices_identified is null or devices_identified >= 0);

comment on column connector_heartbeats.last_run_key is
  'The run key of the last scan this machine completed, as the agent recorded it. Null before the first scan.';
comment on column connector_heartbeats.devices_identified is
  'How many devices that scan identified. Zero is a fact: the scan ran and found nothing.';
