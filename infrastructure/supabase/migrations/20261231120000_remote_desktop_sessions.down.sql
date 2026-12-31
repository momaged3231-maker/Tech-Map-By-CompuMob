drop policy if exists remote_sessions_update_tenant on remote_sessions;
drop policy if exists remote_sessions_insert_tenant on remote_sessions;
drop policy if exists remote_sessions_select_tenant on remote_sessions;

drop index if exists remote_sessions_open_idx;
drop index if exists remote_sessions_tenant_started_idx;

drop table if exists remote_sessions;

alter table assets drop column if exists mesh_node_id;
