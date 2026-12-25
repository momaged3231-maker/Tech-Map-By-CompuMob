-- Reversal: drop the channel map and the two columns the category work added.
--
-- The channel assignments are lost, which is the point of a rollback: the data has
-- nowhere to live once the table is gone. Asset rows themselves are untouched.
drop table if exists nvr_channels;
drop index if exists assets_tenant_category_idx;
alter table assets
  drop column if exists specs,
  drop column if exists category;
drop function if exists nvr_channels_guard();
