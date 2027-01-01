import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

export interface VisitRow {
  id: string;
  siteId: string;
  siteName: string;
  projectId: string | null;
  projectName: string | null;
  technicianUserId: string | null;
  technicianEmail: string | null;
  performedOn: string;
  summary: string;
  createdAt: string;
}

export interface FaultRow {
  id: string;
  siteId: string;
  siteName: string;
  projectId: string | null;
  projectName: string | null;
  assetId: string | null;
  assetTag: string | null;
  assetName: string | null;
  symptom: string;
  openedAt: string;
  closedAt: string | null;
  closedByVisitId: string | null;
  alertId: string | null;
  createdByEmail: string | null;
}

const VISIT_SELECT = `v.id, v.site_id, s.name as site_name, v.project_id, p.name as project_name,
  v.technician_user_id, u.email as technician_email,
  to_char(v.performed_on, 'YYYY-MM-DD') as performed_on, v.summary, v.created_at`;

const FAULT_SELECT = `f.id, f.site_id, s.name as site_name, f.project_id, p.name as project_name,
  f.asset_id, a.asset_tag, a.name as asset_name,
  f.symptom, f.opened_at, f.closed_at, f.closed_by_visit_id, f.alert_id, u.email as created_by_email`;

/**
 * Visits and faults: the write side of "somebody went and did something".
 *
 * Every method takes the caller's client, so opening a fault from an alert is one
 * transaction: the alert is read, the fault is written, and a second press finds the first.
 */
@Injectable()
export class WorkRepository {
  async insertVisit(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      projectId: string | null;
      technicianUserId: string;
      performedOn: string;
      summary: string;
      createdBy: string;
    },
  ): Promise<VisitRow> {
    const { rows } = await client.query<{ id: string }>(
      `insert into visits (tenant_id, site_id, project_id, technician_user_id, performed_on, summary, created_by)
       values ($1, $2, $3, $4, $5::date, $6, $7)
       returning id`,
      [
        input.tenantId,
        input.siteId,
        input.projectId,
        input.technicianUserId,
        input.performedOn,
        input.summary,
        input.createdBy,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Visit insert returned no row');
    const found = await this.findVisit(client, input.tenantId, row.id);
    if (!found) throw new Error('Visit insert returned an id that cannot be read back');
    return found;
  }

  async findVisit(client: PoolClient, tenantId: string, visitId: string): Promise<VisitRow | null> {
    const { rows } = await client.query(
      `select ${VISIT_SELECT}
         from visits v
         join sites s on s.id = v.site_id and s.tenant_id = v.tenant_id
         left join projects p on p.id = v.project_id and p.tenant_id = v.tenant_id
         left join users u on u.id = v.technician_user_id
        where v.tenant_id = $1 and v.id = $2`,
      [tenantId, visitId],
    );
    return rows[0] ? toVisit(rows[0]) : null;
  }

  async listVisits(
    client: PoolClient,
    tenantId: string,
    options: { siteId: string | null; limit: number },
  ): Promise<VisitRow[]> {
    const { rows } = await client.query(
      `select ${VISIT_SELECT}
         from visits v
         join sites s on s.id = v.site_id and s.tenant_id = v.tenant_id
         left join projects p on p.id = v.project_id and p.tenant_id = v.tenant_id
         left join users u on u.id = v.technician_user_id
        where v.tenant_id = $1 and ($2::uuid is null or v.site_id = $2::uuid)
        order by v.performed_on desc, v.created_at desc
        limit $3`,
      [tenantId, options.siteId, options.limit],
    );
    return rows.map(toVisit);
  }

  async insertFault(
    client: PoolClient,
    input: {
      tenantId: string;
      siteId: string;
      projectId: string | null;
      assetId: string | null;
      symptom: string;
      openedAt: string;
      openedBy: string;
      alertId: string | null;
    },
  ): Promise<FaultRow> {
    const { rows } = await client.query<{ id: string }>(
      `insert into faults (tenant_id, site_id, project_id, asset_id, symptom, opened_at, opened_by, alert_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning id`,
      [
        input.tenantId,
        input.siteId,
        input.projectId,
        input.assetId,
        input.symptom,
        input.openedAt,
        input.openedBy,
        input.alertId,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Fault insert returned no row');
    const found = await this.findFault(client, input.tenantId, row.id);
    if (!found) throw new Error('Fault insert returned an id that cannot be read back');
    return found;
  }

  async findFault(client: PoolClient, tenantId: string, faultId: string): Promise<FaultRow | null> {
    const { rows } = await client.query(
      `select ${FAULT_SELECT}
         from faults f
         join sites s on s.id = f.site_id and s.tenant_id = f.tenant_id
         left join projects p on p.id = f.project_id and p.tenant_id = f.tenant_id
         left join assets a on a.id = f.asset_id
         left join users u on u.id = f.opened_by
        where f.tenant_id = $1 and f.id = $2`,
      [tenantId, faultId],
    );
    return rows[0] ? toFault(rows[0]) : null;
  }

  async listFaults(
    client: PoolClient,
    tenantId: string,
    options: { siteId: string | null; status: 'open' | 'closed' | 'all'; limit: number },
  ): Promise<FaultRow[]> {
    const { rows } = await client.query(
      `select ${FAULT_SELECT}
         from faults f
         join sites s on s.id = f.site_id and s.tenant_id = f.tenant_id
         left join projects p on p.id = f.project_id and p.tenant_id = f.tenant_id
         left join assets a on a.id = f.asset_id
         left join users u on u.id = f.opened_by
        where f.tenant_id = $1
          and ($2::uuid is null or f.site_id = $2::uuid)
          and (
            $3::text = 'all'
            or ($3::text = 'open' and f.closed_at is null)
            or ($3::text = 'closed' and f.closed_at is not null)
          )
        order by f.closed_at nulls first, f.opened_at desc
        limit $4`,
      [tenantId, options.siteId, options.status, options.limit],
    );
    return rows.map(toFault);
  }

  /** The alert, read inside the tenant, with the names a fault's symptom needs. */
  async alertForFault(
    client: PoolClient,
    tenantId: string,
    alertId: string,
  ): Promise<{
    id: string;
    kind: string;
    siteId: string;
    assetId: string | null;
    detectedAt: string;
    detail: Record<string, unknown>;
    siteName: string;
    assetTag: string | null;
    assetName: string | null;
  } | null> {
    const { rows } = await client.query<{
      id: string;
      kind: string;
      site_id: string;
      asset_id: string | null;
      detected_at: Date;
      detail: Record<string, unknown>;
      site_name: string;
      asset_tag: string | null;
      asset_name: string | null;
    }>(
      `select al.id, al.kind, al.site_id, al.asset_id, al.detected_at, al.detail,
              s.name as site_name, a.asset_tag, a.name as asset_name
         from alerts al
         join sites s on s.id = al.site_id and s.tenant_id = al.tenant_id
         left join assets a on a.id = al.asset_id
        where al.tenant_id = $1 and al.id = $2`,
      [tenantId, alertId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      kind: row.kind,
      siteId: row.site_id,
      assetId: row.asset_id,
      detectedAt: row.detected_at.toISOString(),
      detail: row.detail ?? {},
      siteName: row.site_name,
      assetTag: row.asset_tag,
      assetName: row.asset_name,
    };
  }

  async faultForAlert(client: PoolClient, tenantId: string, alertId: string): Promise<FaultRow | null> {
    const { rows } = await client.query<{ id: string }>(
      'select id from faults where tenant_id = $1 and alert_id = $2',
      [tenantId, alertId],
    );
    const row = rows[0];
    return row ? this.findFault(client, tenantId, row.id) : null;
  }

  async closeFault(
    client: PoolClient,
    input: { tenantId: string; faultId: string; visitId: string; closedAt: string },
  ): Promise<FaultRow | null> {
    await client.query(
      `update faults
          set closed_at = $3, closed_by_visit_id = $4
        where tenant_id = $1 and id = $2 and closed_at is null`,
      [input.tenantId, input.faultId, input.closedAt, input.visitId],
    );
    return this.findFault(client, input.tenantId, input.faultId);
  }

  /**
   * Whether the project is linked to this site. The composite foreign key already refuses
   * a project of another site, but the refusal would arrive as a database error; this asks
   * first so the API can say what is wrong.
   */
  async projectLinkedToSite(
    client: PoolClient,
    tenantId: string,
    projectId: string,
    siteId: string,
  ): Promise<boolean> {
    const { rows } = await client.query(
      'select 1 from project_sites where tenant_id = $1 and project_id = $2 and site_id = $3',
      [tenantId, projectId, siteId],
    );
    return rows.length > 0;
  }

  async siteExists(client: PoolClient, tenantId: string, siteId: string): Promise<boolean> {
    const { rows } = await client.query('select 1 from sites where tenant_id = $1 and id = $2', [tenantId, siteId]);
    return rows.length > 0;
  }

  async assetSite(client: PoolClient, tenantId: string, assetId: string): Promise<string | null> {
    const { rows } = await client.query<{ site_id: string }>(
      'select site_id from assets where tenant_id = $1 and id = $2',
      [tenantId, assetId],
    );
    return rows[0]?.site_id ?? null;
  }
}

const toVisit = (row: {
  id: string;
  site_id: string;
  site_name: string;
  project_id: string | null;
  project_name: string | null;
  technician_user_id: string | null;
  technician_email: string | null;
  performed_on: string;
  summary: string;
  created_at: Date;
}): VisitRow => ({
  id: row.id,
  siteId: row.site_id,
  siteName: row.site_name,
  projectId: row.project_id,
  projectName: row.project_name,
  technicianUserId: row.technician_user_id,
  technicianEmail: row.technician_email,
  performedOn: row.performed_on,
  summary: row.summary,
  createdAt: row.created_at.toISOString(),
});

const toFault = (row: {
  id: string;
  site_id: string;
  site_name: string;
  project_id: string | null;
  project_name: string | null;
  asset_id: string | null;
  asset_tag: string | null;
  asset_name: string | null;
  symptom: string;
  opened_at: Date;
  closed_at: Date | null;
  closed_by_visit_id: string | null;
  alert_id: string | null;
  created_by_email: string | null;
}): FaultRow => ({
  id: row.id,
  siteId: row.site_id,
  siteName: row.site_name,
  projectId: row.project_id,
  projectName: row.project_name,
  assetId: row.asset_id,
  assetTag: row.asset_tag,
  assetName: row.asset_name,
  symptom: row.symptom,
  openedAt: row.opened_at.toISOString(),
  closedAt: row.closed_at ? row.closed_at.toISOString() : null,
  closedByVisitId: row.closed_by_visit_id,
  alertId: row.alert_id,
  createdByEmail: row.created_by_email,
});
