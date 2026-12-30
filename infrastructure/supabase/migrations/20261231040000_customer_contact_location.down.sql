-- The columns and their guards only; no data was ever moved anywhere else.
alter table customers
  drop constraint if exists customers_coordinates_together,
  drop constraint if exists customers_longitude_range,
  drop constraint if exists customers_latitude_range,
  drop constraint if exists customers_location_text_length,
  drop constraint if exists customers_mobile_length;

alter table customers
  drop column if exists longitude,
  drop column if exists latitude,
  drop column if exists location_text,
  drop column if exists mobile;
