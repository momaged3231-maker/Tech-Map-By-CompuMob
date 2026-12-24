import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { SearchEntityType, SearchHit, SearchMatchField } from '@techmap/contracts';

interface SearchRow {
  entity: SearchEntityType;
  id: string;
  title: string;
  subtitle: string | null;
  matched: SearchMatchField;
  site_id: string | null;
  customer_id: string | null;
}

/**
 * Where a record opens. Every type now has a screen of its own, so a hit links to the
 * record rather than to the list it happens to live on.
 */
function hrefFor(row: SearchRow): string {
  switch (row.entity) {
    case 'customer':
      return `/customers/${row.id}`;
    case 'asset':
      return `/assets/${row.id}`;
    case 'site':
      return `/sites/${row.id}`;
    case 'network':
      return `/networks/${row.id}`;
    case 'document':
      return `/documents/${row.id}`;
  }
}

const toHit = (row: SearchRow): SearchHit => ({
  type: row.entity,
  id: row.id,
  title: row.title,
  subtitle: row.subtitle,
  matched: row.matched,
  siteId: row.site_id,
  customerId: row.customer_id,
  href: hrefFor(row),
});

/**
 * One statement, one round trip, every kind of record.
 *
 * The alternative — a query per type and a merge in JavaScript — is simpler to read
 * but pays a round trip per type and cannot order the whole result set, so the "best
 * five matches" would really be "the best match of five kinds".
 *
 * Rank is exact match, then prefix, then contains, and every branch ends with the
 * title and the id so the order is total and the same query twice gives the same page.
 *
 * An asset is found by its tag, its name, its serial number, the MAC of one of its
 * interfaces, or an address on one of those interfaces — that last one is what makes
 * "10.20.0.5" answerable at all, because addresses hang off interfaces, not assets.
 *
 * `interface_addresses.address` is `inet`, and Postgres has no ILIKE for inet: without
 * the cast to text the planner rejects the whole statement with "operator does not
 * exist: inet ~~* unknown", so every search fails, not only the ones for an address.
 * It has to be written here because the error is a property of the statement, and no
 * amount of matching rows or missing rows changes it.
 */
const SEARCH_SQL = `
with hits as (
  select 'customer'::text as entity, c.id, c.name as title, null::text as subtitle,
         'name'::text as matched, null::uuid as site_id, c.id as customer_id,
         case when lower(c.name) = lower($3) then 0 when c.name ilike $4 then 1 else 2 end as rank
    from customers c
   where c.tenant_id = $2 and c.archived_at is null and c.name ilike $1

  union all
  select 'site', s.id, s.name, cu.name, 'name', s.id, s.customer_id,
         case when lower(s.name) = lower($3) then 0 when s.name ilike $4 then 1 else 2 end
    from sites s
    join customers cu on cu.id = s.customer_id and cu.tenant_id = s.tenant_id
   where s.tenant_id = $2 and s.archived_at is null and s.name ilike $1

  union all
  select 'asset', a.id, a.name,
         a.asset_tag || coalesce(' · ' || a.serial_number, ''),
         case when a.asset_tag ilike $1 then 'assetTag'
              when a.serial_number ilike $1 then 'serialNumber'
              when a.name ilike $1 then 'name'
              when exists (select 1
                             from network_interfaces i
                             join interface_addresses ad
                               on ad.interface_id = i.id and ad.tenant_id = i.tenant_id
                            where i.asset_id = a.id and i.tenant_id = a.tenant_id
                              and ad.address::text ilike $1) then 'ipAddress'
              else 'macAddress' end,
         a.site_id, st.customer_id,
         case when a.asset_tag ilike $3 or a.serial_number ilike $3 then 0
              when a.asset_tag ilike $4 or a.serial_number ilike $4 or a.name ilike $4 then 1
              else 2 end
    from assets a
    join sites st on st.id = a.site_id and st.tenant_id = a.tenant_id
   where a.tenant_id = $2 and a.archived_at is null
     and (a.name ilike $1 or a.asset_tag ilike $1 or a.serial_number ilike $1
          or exists (select 1
                       from network_interfaces i
                       join interface_addresses ad
                         on ad.interface_id = i.id and ad.tenant_id = i.tenant_id
                      where i.asset_id = a.id and i.tenant_id = a.tenant_id
                        and (ad.address::text ilike $1 or i.mac_address ilike $1)))

  union all
  select 'network', n.id, n.name, n.kind, 'name', n.site_id, st.customer_id,
import type { PoolClient } from 'pg';
import type { SearchEntityType, SearchHit, SearchMatchField } from '@techmap/contracts';

interface SearchRow {
  entity: SearchEntityType;
  id: string;
  title: string;
  subtitle: string | null;
  matched: SearchMatchField;
  site_id: string | null;
  customer_id: string | null;
}

/**
 * Where a record opens. Every type now has a screen of its own, so a hit links to the
 * record rather than to the list it happens to live on.
 */
function hrefFor(row: SearchRow): string {
  switch (row.entity) {
    case 'customer':
      return `/customers/${row.id}`;
    case 'asset':
      return `/assets/${row.id}`;
    case 'site':
      return `/sites/${row.id}`;
    case 'network':
      return `/networks/${row.id}`;
    case 'document':
      return `/documents/${row.id}`;
  }
}

const toHit = (row: SearchRow): SearchHit => ({
  type: row.entity,
  id: row.id,
  title: row.title,
  subtitle: row.subtitle,
  matched: row.matched,
  siteId: row.site_id,
  customerId: row.customer_id,
  href: hrefFor(row),
});

/**
 * One statement, one round trip, every kind of record.
 *
 * The alternative — a query per type and a merge in JavaScript — is simpler to read
 * but pays a round trip per type and cannot order the whole result set, so the "best
 * five matches" would really be "the best match of five kinds".
 *
 * Rank is exact match, then prefix, then contains, and every branch ends with the
 * title and the id so the order is total and the same query twice gives the same page.
 *
 * An asset is found by its tag, its name, its serial number, the MAC of one of its
 * interfaces, or an address on one of those interfaces — that last one is what makes
 * "10.20.0.5" answerable at all, because addresses hang off interfaces, not assets.
 *
 * `interface_addresses.address` is `inet`, and Postgres has no ILIKE for inet: without
 * the cast to text the planner rejects the whole statement with "operator does not
 * exist: inet ~~* unknown", so every search fails, not only the ones for an address.
 * It has to be written here because the error is a property of the statement, and no
 * amount of matching rows or missing rows changes it.
 */
const SEARCH_SQL = `
with hits as (
  select 'customer'::text as entity, c.id, c.name as title, null::text as subtitle,
         'name'::text as matched, null::uuid as site_id, c.id as customer_id,
         case when lower(c.name) = lower($3) then 0 when c.name ilike $4 then 1 else 2 end as rank
    from customers c
   where c.tenant_id = $2 and c.archived_at is null and c.name ilike $1

  union all
  select 'site', s.id, s.name, cu.name, 'name', s.id, s.customer_id,
         case when lower(s.name) = lower($3) then 0 when s.name ilike $4 then 1 else 2 end
    from sites s
    join customers cu on cu.id = s.customer_id and cu.tenant_id = s.tenant_id
   where s.tenant_id = $2 and s.archived_at is null and s.name ilike $1

  union all
  select 'asset', a.id, a.name,
         a.asset_tag || coalesce(' · ' || a.serial_number, ''),
         case when a.asset_tag ilike $1 then 'assetTag'
              when a.serial_number ilike $1 then 'serialNumber'
              when a.name ilike $1 then 'name'
              when exists (select 1
                             from network_interfaces i
                             join interface_addresses ad
                               on ad.interface_id = i.id and ad.tenant_id = i.tenant_id
                            where i.asset_id = a.id and i.tenant_id = a.tenant_id
                              and ad.address::text ilike $1) then 'ipAddress'
              else 'macAddress' end,
         a.site_id, st.customer_id,
         case when a.asset_tag ilike $3 or a.serial_number ilike $3 then 0
              when a.asset_tag ilike $4 or a.serial_number ilike $4 or a.name ilike $4 then 1
              else 2 end
    from assets a
    join sites st on st.id = a.site_id and st.tenant_id = a.tenant_id
   where a.tenant_id = $2 and a.archived_at is null
     and (a.name ilike $1 or a.asset_tag ilike $1 or a.serial_number ilike $1
          or exists (select 1
                       from network_interfaces i
                       join interface_addresses ad
                         on ad.interface_id = i.id and ad.tenant_id = i.tenant_id
                      where i.asset_id = a.id and i.tenant_id = a.tenant_id
                        and (ad.address::text ilike $1 or i.mac_address ilike $1)))

  union all
  select 'network', n.id, n.name, n.kind, 'name', n.site_id, st.customer_id,
         case when lower(n.name) = lower($3) then 0 when n.name ilike $4 then 1 else 2 end
    from networks n
    left join sites st on st.id = n.site_id and st.tenant_id = n.tenant_id
   where n.tenant_id = $2 and n.archived_at is null
     and (n.name ilike $1 or coalesce(n.description, '') ilike $1)

  union all
  select 'network', sg.id, sg.name, sg.cidr::text, 'cidr', n.site_id, st.customer_id,
         case when sg.cidr::text = $3 then 0 when sg.cidr::text ilike $4 then 1 else 2 end
    from network_segments sg
    join networks n on n.id = sg.network_id and n.tenant_id = sg.tenant_id
    left join sites st on st.id = n.site_id and st.tenant_id = n.tenant_id
   where sg.tenant_id = $2 and (sg.name ilike $1 or sg.cidr::text ilike $1)

  union all
  select 'document', d.id, d.title, d.original_filename,
         case when d.original_filename ilike $1 then 'filename' else 'title' end,
         null::uuid, null::uuid,
         case when lower(d.title) = lower($3) then 0 when d.title ilike $4 then 1 else 2 end
    from documents d
   where d.tenant_id = $2
     and d.deleted_at is null
     and not exists (select 1 from documents n
                      where n.supersedes_id = d.id and n.tenant_id = d.tenant_id)
     and (d.title ilike $1 or d.original_filename ilike $1)
)
select entity, id, title, subtitle, matched, site_id, customer_id
  from hits
 where entity = any($5::text[])
 order by rank, lower(title), id
 limit $6`;

@Injectable()
export class SearchRepository {
  async search(
    client: PoolClient,
    tenantId: string,
    options: { term: string; types: readonly SearchEntityType[]; limit: number },
  ): Promise<SearchHit[]> {
    const { rows } = await client.query<SearchRow>(SEARCH_SQL, [
      `%${options.term}%`,
      tenantId,
      options.term,
      `${options.term}%`,
      options.types,
      options.limit + 1,
    ]);
    return rows.map(toHit);
  }
}
