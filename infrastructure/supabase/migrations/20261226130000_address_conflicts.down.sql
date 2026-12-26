drop index if exists interface_addresses_tenant_address_idx;
alter table interface_addresses drop column if exists conflict_acknowledged_at;
