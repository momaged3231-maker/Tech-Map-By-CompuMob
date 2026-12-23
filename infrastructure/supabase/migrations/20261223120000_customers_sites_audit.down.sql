-- Rollback for 20261223120000_customers_sites_audit.

drop policy if exists audit_events_insert_tenant on audit_events;
drop policy if exists audit_events_select_tenant on audit_events;
drop policy if exists sites_update_tenant on sites;
drop policy if exists sites_insert_tenant on sites;
drop policy if exists sites_select_tenant on sites;
drop policy if exists customers_update_tenant on customers;
drop policy if exists customers_insert_tenant on customers;
drop policy if exists customers_select_tenant on customers;

drop table if exists audit_events;
drop table if exists sites;
drop table if exists customers;
