-- The review of what a scan found.
--
-- 0030 records a candidate as the agent's *claim* about a device, and leaves asset_id null
-- until a person links it. This adds the record of that decision: who made it, when, and - when
-- the person chose to create a new asset instead of linking an existing one - which asset came
-- out of it. The candidate keeps its own row either way: a decision never rewrites what the scan
-- saw, so a later review can still tell what the device reported from what was documented.
alter table discovery_candidates
  add column decided_by uuid references users (id) on delete set null,
  add column decided_at timestamptz,
  add column decision_note text,
  add column created_asset_id uuid references assets (id) on delete set null;

-- The review screen reads "unreviewed candidates for this site, newest evidence first".
create index discovery_candidates_review_idx
  on discovery_candidates (tenant_id, site_id, state, last_seen_at desc);

comment on column discovery_candidates.decided_by is
  'The person who linked, ignored or created an asset from this candidate. Null until reviewed.';
comment on column discovery_candidates.created_asset_id is
  'Set only when the reviewer created a new asset from this candidate, so the two are traceable.';
