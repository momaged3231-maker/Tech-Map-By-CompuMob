-- A failing upload has to say why.
--
-- connector_heartbeats carried a state and a code but no sentence, and the agent sent a null
-- code, so a connector that had been retrying the same batch for hours showed "send-failed"
-- with nothing beside it. The panel could say that something was wrong and not what.
--
-- The agent already writes the reason to its own status file (the server's status and message
-- for the failed send); this column is where that reason lands so the panel can show it.
alter table connector_heartbeats add column if not exists last_error_message text;
