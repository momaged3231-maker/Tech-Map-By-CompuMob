-- A customer's mobile number and where they are.
--
-- Mo asked on 2026-12-31 for the customer record to hold the client's mobile and a Google
-- location. Additive only: four nullable columns and their guards, nothing renamed or dropped.
-- ADR-0036.
--
-- The location is stored twice on purpose: the text the person typed or pasted (an address, or
-- a Google Maps link) is kept exactly as they gave it, and the coordinates are lifted from that
-- link when it carries them, so the map opens without any paid Google API key. Either can be
-- absent; a customer with only an address still gets a map, and a customer with only a link
-- that had no coordinates still keeps the link.
--
-- Transaction control is owned by the runner: this file must not contain BEGIN/COMMIT.

alter table customers
  add column mobile text,
  add column location_text text,
  add column latitude double precision,
  add column longitude double precision;

alter table customers
  add constraint customers_mobile_length
    check (mobile is null or length(btrim(mobile)) between 3 and 40),
  add constraint customers_location_text_length
    check (location_text is null or length(btrim(location_text)) <= 500),
  add constraint customers_latitude_range
    check (latitude is null or (latitude >= -90 and latitude <= 90)),
  add constraint customers_longitude_range
    check (longitude is null or (longitude >= -180 and longitude <= 180)),
  -- A half coordinate is a bug, not a place.
  add constraint customers_coordinates_together
    check ((latitude is null) = (longitude is null));

comment on column customers.mobile is 'The client''s mobile number, as typed. Null when nobody has recorded one.';
comment on column customers.location_text is 'An address or a Google Maps link, exactly as the person pasted it.';
comment on column customers.latitude is 'Lifted from a pasted Maps link when it carried coordinates; null otherwise.';
