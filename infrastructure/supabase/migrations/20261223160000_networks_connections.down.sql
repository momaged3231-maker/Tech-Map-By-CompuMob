-- Rollback for 20261223160000_networks_connections.

drop policy if exists connection_endpoints_insert_tenant on connection_endpoints;
drop policy if exists connection_endpoints_select_tenant on connection_endpoints;
drop policy if exists connections_update_tenant on connections;
drop policy if exists connections_insert_tenant on connections;
drop policy if exists connections_select_tenant on connections;
drop policy if exists segment_members_insert_tenant on segment_members;
drop policy if exists segment_members_select_tenant on segment_members;
drop policy if exists network_segments_update_tenant on network_segments;
drop policy if exists network_segments_insert_tenant on network_segments;
drop policy if exists network_segments_select_tenant on network_segments;
drop policy if exists networks_update_tenant on networks;
drop policy if exists networks_insert_tenant on networks;
drop policy if exists networks_select_tenant on networks;
drop policy if exists vlans_update_tenant on vlans;
drop policy if exists vlans_insert_tenant on vlans;
drop policy if exists vlans_select_tenant on vlans;

drop trigger if exists connection_endpoints_provenance_guard on connection_endpoints;
drop trigger if exists connections_provenance_guard on connections;
drop trigger if exists segment_members_provenance_guard on segment_members;
drop trigger if exists network_segments_provenance_guard on network_segments;
drop trigger if exists networks_provenance_guard on networks;
drop trigger if exists vlans_provenance_guard on vlans;

drop table if exists connection_endpoints;
drop table if exists connections;
drop table if exists segment_members;
drop table if exists network_segments;
drop table if exists networks;
drop table if exists vlans;
