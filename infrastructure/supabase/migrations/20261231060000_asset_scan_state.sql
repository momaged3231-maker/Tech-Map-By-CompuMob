-- The asset lists show the device's address and what the connector last saw of it, in place of
-- the tag the system generated.
--
-- Mo asked on 2026-12-31 for the generated asset tag to come out of the lists, with the device's
-- IP address and its real state from the connector's scan in its place. The tag itself stays on
-- the asset and in the data model: nothing is migrated away, renamed or dropped, and the tag is
-- still on the asset's own page.
--
-- No column is added here: the address already lives on interface_addresses (and, for a device
-- the connector saw but nobody documented, on discovery_candidates.last_address), and the
-- observations on discovery_candidates. This migration adds only the index the list's per-row
-- lookups need, so the assets screen does not scan the candidate table once per row.
--
-- ADR-0037. Transaction control is owned by the runner: this file must not contain BEGIN/COMMIT.

create index discovery_candidates_tenant_asset_idx
  on discovery_candidates (tenant_id, asset_id, last_seen_at desc)
  where asset_id is not null;
