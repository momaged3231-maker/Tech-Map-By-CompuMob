-- Reverses 20261231060000_asset_scan_state.sql. Only the index the list added goes; no row and no
-- column was ever created by this migration.
drop index if exists discovery_candidates_tenant_asset_idx;
