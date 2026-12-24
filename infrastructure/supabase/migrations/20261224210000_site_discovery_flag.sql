-- Consent, simplified: one flag and one timestamp on the site, instead of a record with a
-- term, a renewal and an evidence essay.
--
-- The product owner asked for the ceremony to go and the gate to stay. The gate is a single
-- question - has this site been allowed to be scanned, and since when - so it lives on the
-- site row where it can be read in the same query as the site itself.
--
-- The ranges stay, because they are not ceremony: an agent that does not know which ranges it
-- may walk cannot walk any, and a scan that guesses is the thing the permission exists to
-- prevent.

alter table sites
  add column discovery_allowed_at timestamptz;

alter table sites
  add column discovery_subnets text[] not null default '{}';

comment on column sites.discovery_allowed_at is
  'When the client agreed this site may be scanned. Null means not allowed, and no scan runs.';
comment on column sites.discovery_subnets is
  'The ranges the agent may walk for this site. Empty means nothing is scanned.';

-- Fold what 20261224200000 already recorded: the newest live consent per site becomes the
-- site's flag. Historical consents are left in their table untouched by this migration.
update sites s
   set discovery_allowed_at = c.granted_at,
       discovery_subnets = c.subnets
  from (
        select distinct on (site_id) site_id, granted_at, subnets
          from discovery_consents
         where revoked_at is null
           and expires_at > now()
         order by site_id, granted_at desc
       ) c
 where c.site_id = s.id;
