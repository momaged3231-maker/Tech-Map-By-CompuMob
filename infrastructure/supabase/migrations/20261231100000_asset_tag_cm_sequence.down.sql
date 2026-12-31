-- Reverses 20261231100000_asset_tag_cm_sequence.sql, except the numbers themselves.
--
-- Renumbering back to TM- would be a second rewrite of every asset's identifier, and the tags
-- the assets carry now are the ones printed, photographed and written on the devices. A rollback
-- stops the generator and restores the old default; it does not rename the fleet again.
drop trigger if exists assets_generated_tag on assets;
drop function if exists assets_set_generated_tag();
drop function if exists next_asset_tag(uuid);
drop table if exists tenant_asset_tag_counters;

alter table assets alter column asset_tag
  set default ('TM-' || lpad(nextval('asset_tag_seq')::text, 6, '0'));

-- The format and uniqueness constraints stay as the new migration left them: CM- rows exist, so
-- tightening either one back would fail on the data rather than roll the change back.
