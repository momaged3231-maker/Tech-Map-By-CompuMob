drop index if exists discovery_candidates_review_idx;

alter table discovery_candidates
  drop column if exists created_asset_id,
  drop column if exists decision_note,
  drop column if exists decided_at,
  drop column if exists decided_by;
