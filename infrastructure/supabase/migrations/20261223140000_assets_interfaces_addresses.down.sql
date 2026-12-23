-- Rollback for 20261223140000_assets_interfaces_addresses.

drop policy if exists interface_addresses_update_tenant on interface_addresses;
drop policy if exists interface_addresses_insert_tenant on interface_addresses;
drop policy if exists interface_addresses_select_tenant on interface_addresses;
drop policy if exists network_interfaces_update_tenant on network_interfaces;
drop policy if exists network_interfaces_insert_tenant on network_interfaces;
drop policy if exists network_interfaces_select_tenant on network_interfaces;
drop policy if exists assets_update_tenant on assets;
drop policy if exists assets_insert_tenant on assets;
drop policy if exists assets_select_tenant on assets;
drop policy if exists device_models_update_tenant on device_models;
drop policy if exists device_models_insert_tenant on device_models;
drop policy if exists device_models_select_tenant on device_models;
drop policy if exists manufacturers_update_tenant on manufacturers;
drop policy if exists manufacturers_insert_tenant on manufacturers;
drop policy if exists manufacturers_select_tenant on manufacturers;

drop trigger if exists interface_addresses_provenance_guard on interface_addresses;
drop trigger if exists network_interfaces_provenance_guard on network_interfaces;
drop trigger if exists assets_provenance_guard on assets;
drop trigger if exists assets_tag_immutable on assets;
drop function if exists provenance_guard();
drop function if exists assets_tag_immutable();

drop table if exists interface_addresses;
drop table if exists network_interfaces;
drop table if exists assets;
drop table if exists device_models;
drop table if exists manufacturers;

drop sequence if exists asset_tag_seq;
