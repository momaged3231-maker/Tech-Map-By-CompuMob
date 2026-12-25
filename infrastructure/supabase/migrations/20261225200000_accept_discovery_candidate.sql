-- Accepting a discovery candidate writes facts a scan observed, and the provenance
-- guard (20261223140000_assets_interfaces_addresses.sql) refuses any such row from an
-- ordinary tenant request: a request from the app may only record documented facts.
-- That rule stays exactly as it is. The one sanctioned path is this function, which
-- runs with its owner's privileges, so the guard sees the owner rather than the app's
-- role. The asset, its interface, its address and the link back to the candidate are
-- written in one statement of work: either all of it lands or none of it does.
--
-- The type is not decided here. The API passes the category it could support from what
-- the device itself reported, and 'other' when it could not. No specification field is
-- written here at all, so they read "Not recorded" until a person records them.

create or replace function accept_discovery_candidate(
  p_tenant_id uuid,
  p_candidate_id uuid,
  p_user_id uuid,
  p_name text,
  p_asset_tag text,
  p_category text,
  p_note text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate record;
  new_asset_id uuid;
  new_interface_id uuid;
  seen_sentence text;
begin
  select site_id, mac_address, serial_number, sys_name, vendor, model, last_address,
         first_seen_at, last_seen_at
    into candidate
    from discovery_candidates
   where tenant_id = p_tenant_id and id = p_candidate_id and state = 'unreviewed'
     for update;

  if not found then
    return null;
  end if;

  select concat_ws(', ',
    case when candidate.sys_name is not null then 'answers as ' || candidate.sys_name end,
    nullif(concat_ws(' ', candidate.vendor, candidate.model), ''),
    'first seen ' || to_char(candidate.first_seen_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC',
    'last seen ' || to_char(candidate.last_seen_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC')
    into seen_sentence;

  -- The tag is the column's own default when nobody supplied one, so the scan never
  -- invents an identifier a client will read as theirs. Passing NULL explicitly would
  -- override that default and hit the not-null constraint instead.
  if p_asset_tag is null then
    insert into assets (tenant_id, site_id, name, serial_number, category, provenance, status, notes, created_by)
    values (p_tenant_id, candidate.site_id, p_name, candidate.serial_number, p_category, 'observed', 'active',
            concat('Found by a scan: ', seen_sentence,
                   '. The type and the fields on this asset were not filled in from the scan; record them from the device.',
                   case when p_note is not null then ' ' || p_note else '' end),
            p_user_id)
    returning id into new_asset_id;
  else
    insert into assets (tenant_id, site_id, asset_tag, name, serial_number, category, provenance, status, notes, created_by)
    values (p_tenant_id, candidate.site_id, p_asset_tag, p_name, candidate.serial_number, p_category, 'observed', 'active',
            concat('Found by a scan: ', seen_sentence,
                   '. The type and the fields on this asset were not filled in from the scan; record them from the device.',
                   case when p_note is not null then ' ' || p_note else '' end),
            p_user_id)
    returning id into new_asset_id;
  end if;

  if candidate.mac_address is not null then
    insert into network_interfaces (tenant_id, asset_id, name, mac_address, kind, provenance, created_by)
    values (p_tenant_id, new_asset_id, 'eth0', lower(candidate.mac_address), 'ethernet', 'observed', p_user_id)
    returning id into new_interface_id;

    if candidate.last_address is not null then
      insert into interface_addresses (tenant_id, interface_id, address, is_primary, provenance, created_by)
      values (p_tenant_id, new_interface_id, cast(candidate.last_address as inet), true, 'observed', p_user_id)
      on conflict (interface_id, address) do nothing;
    end if;
  end if;

  update discovery_candidates
     set state = 'linked', asset_id = new_asset_id, created_asset_id = new_asset_id,
         decided_by = p_user_id, decided_at = now(), decision_note = p_note
   where tenant_id = p_tenant_id and id = p_candidate_id and state = 'unreviewed';

  return new_asset_id;
end;
$$;

revoke all on function accept_discovery_candidate(uuid, uuid, uuid, text, text, text, text) from public;
grant execute on function accept_discovery_candidate(uuid, uuid, uuid, text, text, text, text) to authenticated;

comment on function accept_discovery_candidate(uuid, uuid, uuid, text, text, text, text) is
  'The one path that may record an accepted scan as observed evidence. Returns the new asset id, or null when the candidate was already decided.';
