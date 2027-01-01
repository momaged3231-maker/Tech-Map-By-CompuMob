import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { SiteReportSource } from '../report.builder';

/**
 * Reads everything one site report needs, in six tenant-scoped queries.
 *
 * Read-only: no audit event, no writes, no storage access. RLS applies as it does
 * for every other read, so a caller only ever sees their own tenant's rows.
 */
@Injectable()
export class ReportRepository {
  async loadSiteReport(
    client: PoolClient,
    tenantId: string,
    siteId: string,
    generatedAt: string,
  ): Promise<SiteReportSource | null> {
    const site = await client.query<{ site_name: string; customer_name: string }>(
      `select s.name as site_name, c.name as customer_name
         from sites s
         join customers c on c.id = s.customer_id and c.tenant_id = s.tenant_id
        where s.tenant_id = $1 and s.id = $2`,
      [tenantId, siteId],
    );
    const header = site.rows[0];
    if (!header) return null;

    const assets = await client.query<{
      asset_tag: string;
      name: string;
      status: string;
      category: string;
      specs: Record<string, string | number>;
      manufacturer_name: string | null;
      model_name: string | null;
      location_name: string | null;
      provenance: string;
    }>(
      `select a.asset_tag, a.name, a.status::text as status, a.category, a.specs,
              m.name as manufacturer_name, d.name as model_name,
              (select l.name from locations l where l.id = a.location_id and l.tenant_id = a.tenant_id) as location_name,
              a.provenance::text as provenance
         from assets a
         left join manufacturers m on m.id = a.manufacturer_id and m.tenant_id = a.tenant_id
         left join device_models d on d.id = a.model_id and d.tenant_id = a.tenant_id
        where a.tenant_id = $1 and a.site_id = $2 and a.archived_at is null
        order by a.asset_tag`,
      [tenantId, siteId],
    );

    const interfaces = await client.query<{
      asset_tag: string;
      name: string;
      kind: string;
      mac_address: string | null;
    }>(
      `select a.asset_tag, i.name, i.kind::text as kind, i.mac_address
         from network_interfaces i
         join assets a on a.id = i.asset_id and a.tenant_id = i.tenant_id
        where i.tenant_id = $1 and a.site_id = $2 and a.archived_at is null
        order by a.asset_tag, i.name`,
      [tenantId, siteId],
    );

    const addresses = await client.query<{
      asset_tag: string;
      interface_name: string;
      address: string;
      is_primary: boolean;
    }>(
      `select a.asset_tag, i.name as interface_name, host(ad.address) as address, ad.is_primary
         from interface_addresses ad
         join network_interfaces i on i.id = ad.interface_id and i.tenant_id = ad.tenant_id
         join assets a on a.id = i.asset_id and a.tenant_id = i.tenant_id
        where ad.tenant_id = $1 and a.site_id = $2 and a.archived_at is null
        order by a.asset_tag, i.name, ad.is_primary desc, host(ad.address)`,
      [tenantId, siteId],
    );

    const segments = await client.query<{
      network_name: string;
      name: string;
      cidr: string;
      gateway: string | null;
      vlan_number: number | null;
      vlan_name: string | null;
      member_count: number;
    }>(
      `select n.name as network_name, s.name, s.cidr::text as cidr, host(s.gateway) as gateway,
              v.vlan_number, v.name as vlan_name,
              (select count(*)::int from segment_members sm
                where sm.tenant_id = s.tenant_id and sm.segment_id = s.id) as member_count
         from network_segments s
         join networks n on n.id = s.network_id and n.tenant_id = s.tenant_id
         left join vlans v on v.id = s.vlan_id and v.tenant_id = s.tenant_id
        where s.tenant_id = $1 and n.site_id = $2 and n.archived_at is null
        order by s.cidr`,
      [tenantId, siteId],
    );

    const connections = await client.query<{
      id: string;
      label: string | null;
      kind: string;
      endpoints: string[] | null;
    }>(
      `select c.id, c.label, c.kind::text as kind,
              array_remove(array_agg(
                case
                  when e.interface_id is not null then a.asset_tag || ' ' || i.name
                  when e.asset_id is not null then a2.asset_tag
                  else null
                end order by e.position
              ), null) as endpoints
         from connections c
         left join connection_endpoints e on e.connection_id = c.id and e.tenant_id = c.tenant_id
         left join network_interfaces i on i.id = e.interface_id and i.tenant_id = e.tenant_id
         left join assets a on a.id = i.asset_id and a.tenant_id = i.tenant_id
         left join assets a2 on a2.id = e.asset_id and a2.tenant_id = e.tenant_id
        where c.tenant_id = $1
          and c.archived_at is null
          and exists (
            select 1
              from connection_endpoints e2
              join network_interfaces i2 on i2.id = e2.interface_id and i2.tenant_id = e2.tenant_id
              join assets a3 on a3.id = i2.asset_id and a3.tenant_id = i2.tenant_id
             where e2.connection_id = c.id and a3.site_id = $2
          )
        group by c.id, c.label, c.kind
        order by coalesce(c.label, c.kind)`,
      [tenantId, siteId],
    );

    // The current version of every document attached to the site itself or to one of
    // its assets. Superseded versions and deleted documents are history, not the
    // site's paperwork, so a client reading the report is never handed two answers.
    const documents = await client.query<{
      title: string;
      kind: string;
      filename: string;
      version: number;
      added_at: Date;
    }>(
      `select distinct d.title, d.kind::text as kind, d.original_filename as filename,
              d.version, d.created_at as added_at
         from documents d
         join document_links l on l.document_id = d.id and l.tenant_id = d.tenant_id
         left join assets a on a.id = l.asset_id and a.tenant_id = l.tenant_id
        where d.tenant_id = $1
          and d.deleted_at is null
          and (l.site_id = $2 or (a.site_id = $2 and a.archived_at is null))
          and not exists (
            select 1 from documents n where n.supersedes_id = d.id and n.tenant_id = d.tenant_id
          )
        order by d.title, d.version`,
      [tenantId, siteId],
    );

    // The channel map, read for the same site. An NVR with no channels has none
    // recorded, which the report says rather than pretending the recorder is empty.
    const channels = await client.query<{
      nvr_tag: string;
      nvr_name: string;
      channel_number: number;
      camera_tag: string | null;
      camera_name: string | null;
    }>(
      `select nvr.asset_tag as nvr_tag, nvr.name as nvr_name, c.channel_number,
              camera.asset_tag as camera_tag, camera.name as camera_name
         from nvr_channels c
         join assets nvr on nvr.id = c.nvr_asset_id and nvr.tenant_id = c.tenant_id
         left join assets camera on camera.id = c.camera_asset_id and camera.tenant_id = c.tenant_id
        where c.tenant_id = $1 and nvr.site_id = $2 and nvr.archived_at is null
        order by nvr.asset_tag, c.channel_number`,
      [tenantId, siteId],
    );

    // The work at this site, kept small: the last ten of each, newest first, with the
    // project each one belonged to. count(*) over () carries the full total, so the
    // section can say "the last ten of forty" instead of quietly truncating.
    const visits = await client.query<{
      performed_on: string;
      technician: string | null;
      summary: string;
      project_name: string | null;
      total: string;
    }>(
      `select to_char(v.performed_on, 'YYYY-MM-DD') as performed_on,
              coalesce(u.display_name, 'unknown') as technician,
              v.summary, p.name as project_name, count(*) over () as total
         from visits v
         left join users u on u.id = v.technician_user_id
         left join projects p on p.id = v.project_id and p.tenant_id = v.tenant_id
        where v.tenant_id = $1 and v.site_id = $2
        order by v.performed_on desc, v.created_at desc
        limit 10`,
      [tenantId, siteId],
    );

    const faults = await client.query<{
      opened_at: Date;
      closed_at: Date | null;
      symptom: string;
      asset_tag: string | null;
      asset_name: string | null;
      project_name: string | null;
      total: string;
    }>(
      `select f.opened_at, f.closed_at, f.symptom, a.asset_tag, a.name as asset_name,
              p.name as project_name, count(*) over () as total
         from faults f
         left join assets a on a.id = f.asset_id and a.tenant_id = f.tenant_id
         left join projects p on p.id = f.project_id and p.tenant_id = f.tenant_id
        where f.tenant_id = $1 and f.site_id = $2
        order by f.closed_at nulls first, f.opened_at desc
        limit 10`,
      [tenantId, siteId],
    );

    return {
      site: { name: header.site_name, customerName: header.customer_name },
      assets: assets.rows.map((row) => ({
        assetTag: row.asset_tag,
        name: row.name,
        status: row.status,
        category: row.category,
        specs: row.specs ?? {},
        manufacturerName: row.manufacturer_name,
        modelName: row.model_name,
        locationName: row.location_name,
        provenance: row.provenance,
      })),
      channels: channels.rows.map((row) => ({
        nvrTag: row.nvr_tag,
        nvrName: row.nvr_name,
        channelNumber: row.channel_number,
        cameraTag: row.camera_tag,
        cameraName: row.camera_name,
      })),
      interfaces: interfaces.rows.map((row) => ({
        assetTag: row.asset_tag,
        name: row.name,
        kind: row.kind,
        macAddress: row.mac_address,
      })),
      addresses: addresses.rows.map((row) => ({
        assetTag: row.asset_tag,
        interfaceName: row.interface_name,
        address: row.address,
        primary: row.is_primary,
      })),
      segments: segments.rows.map((row) => ({
        networkName: row.network_name,
        name: row.name,
        cidr: row.cidr,
        gateway: row.gateway,
        vlanNumber: row.vlan_number,
        vlanName: row.vlan_name,
        memberCount: row.member_count,
      })),
      connections: connections.rows.map((row) => ({
        label: row.label ?? `${row.kind} connection`,
        kind: row.kind,
        endpoints: row.endpoints ?? [],
      })),
      documents: documents.rows.map((row) => ({
        title: row.title,
        kind: row.kind,
        filename: row.filename,
        version: row.version,
        addedAt: row.added_at.toISOString(),
      })),
      work: {
        visits: visits.rows.map((row) => ({
          performedOn: row.performed_on,
          technician: row.technician,
          summary: row.summary,
          projectName: row.project_name,
        })),
        visitsTotal: Number(visits.rows[0]?.total ?? 0),
        faults: faults.rows.map((row) => ({
          openedAt: row.opened_at.toISOString(),
          closedAt: row.closed_at ? row.closed_at.toISOString() : null,
          symptom: row.symptom,
          assetTag: row.asset_tag,
          assetName: row.asset_name,
          projectName: row.project_name,
        })),
        faultsTotal: Number(faults.rows[0]?.total ?? 0),
      },
      generatedAt,
    };
  }
}
