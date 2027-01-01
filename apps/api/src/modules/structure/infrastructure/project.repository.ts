import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { ProjectSummary, SiteSummary } from '@techmap/contracts';

interface ProjectRow {
  id: string;
  customer_id: string;
  name: string;
  description: string | null;
  created_at: Date;
  archived_at: Date | null;
}

const PROJECT_COLUMNS = 'id, customer_id, name, description, created_at, archived_at';

interface SiteRow {
  id: string;
  customer_id: string;
  name: string;
  created_at: Date;
  archived_at: Date | null;
}

function toProject(row: ProjectRow): ProjectSummary {
  return {
    id: row.id,
    customerId: row.customer_id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at.toISOString(),
    archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
  };
}

/** Sort allowlist for project lists. */
/** The sites of a project: a project can hold many, so its list pages too. */
export const PROJECT_SITE_SORTS: SortSpec = {
  columns: {
    name: { expr: 's.name', cast: 'text' },
    createdAt: { expr: 's.created_at', cast: 'timestamptz' },
  },
  default: 'name',
  defaultDirection: 'asc',
};

export const PROJECT_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

@Injectable()
export class ProjectRepository {
  async listProjects(
    client: PoolClient,
    tenantId: string,
    options: {
      customerId?: string | undefined;
      siteId?: string | undefined;
      includeArchived?: boolean | undefined;
      search?: string | null | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<ProjectSummary>> {
    return pagedQuery<ProjectRow, ProjectSummary>({
      client,
      select: PROJECT_COLUMNS,
      from: 'projects',
      where: [
        'tenant_id = $1',
        '($2::uuid is null or customer_id = $2::uuid)',
        '($3::boolean or archived_at is null)',
        // A project answers for a site when it is linked to it; the link lives in project_sites.
        '($4::uuid is null or exists (select 1 from project_sites ps where ps.tenant_id = projects.tenant_id and ps.project_id = projects.id and ps.site_id = $4::uuid))',
      ],
      values: [
        tenantId,
        options.customerId ?? null,
        options.includeArchived ?? false,
        options.siteId ?? null,
      ],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      map: toProject,
    });
  }

  async findProject(client: PoolClient, tenantId: string, projectId: string): Promise<ProjectSummary | null> {
    const { rows } = await client.query<ProjectRow>(
      `select ${PROJECT_COLUMNS} from projects where tenant_id = $1 and id = $2`,
      [tenantId, projectId],
    );
    const row = rows[0];
    return row ? toProject(row) : null;
  }

  async insertProject(
    client: PoolClient,
    input: { tenantId: string; customerId: string; name: string; description: string | null; createdBy: string },
  ): Promise<ProjectSummary> {
    const { rows } = await client.query<ProjectRow>(
      `insert into projects (tenant_id, customer_id, name, description, created_by)
       values ($1, $2, $3, $4, $5)
       returning ${PROJECT_COLUMNS}`,
      [input.tenantId, input.customerId, input.name, input.description, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toProject(row);
  }

  async updateProject(
    client: PoolClient,
    input: { tenantId: string; projectId: string; name: string; description: string | null },
  ): Promise<ProjectSummary | null> {
    const { rows } = await client.query<ProjectRow>(
      `update projects set name = $3, description = $4
        where tenant_id = $1 and id = $2
        returning ${PROJECT_COLUMNS}`,
      [input.tenantId, input.projectId, input.name, input.description],
    );
    const row = rows[0];
    return row ? toProject(row) : null;
  }

  async listProjectSites(
    client: PoolClient,
    tenantId: string,
    projectId: string,
    page: PageQuery,
  ): Promise<Paged<SiteSummary>> {
    return pagedQuery<SiteRow, SiteSummary>({
      client,
      select: 's.id, s.customer_id, s.name, s.created_at, s.archived_at',
      from: 'project_sites ps join sites s on s.id = ps.site_id and s.tenant_id = ps.tenant_id',
      where: ['ps.tenant_id = $1', 'ps.project_id = $2'],
      values: [tenantId, projectId],
      page,
      idExpr: 's.id',
      map: (row) => ({
        id: row.id,
        customerId: row.customer_id,
        name: row.name,
        createdAt: row.created_at.toISOString(),
        archivedAt: row.archived_at ? row.archived_at.toISOString() : null,
      }),
    });
  }

  /** Whether this project already holds this site; the link endpoint needs one answer. */
  async isSiteLinked(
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

  /**
   * Links a site to a project. The join carries the customer on both sides, so a
   * site of another customer simply matches no row; the caller decides what that
   * means instead of learning whether the id exists elsewhere.
   * Returns false when the link already existed.
   */
  async linkSite(
    client: PoolClient,
    input: { tenantId: string; projectId: string; siteId: string; linkedBy: string },
  ): Promise<boolean> {
    const { rows } = await client.query<{ project_id: string }>(
      `insert into project_sites (tenant_id, project_id, customer_id, site_id, linked_by)
       select p.tenant_id, p.id, p.customer_id, s.id, $4
         from projects p
         join sites s
           on s.tenant_id = p.tenant_id and s.customer_id = p.customer_id
        where p.tenant_id = $1 and p.id = $2 and s.id = $3
       on conflict (project_id, site_id) do nothing
       returning project_id`,
      [input.tenantId, input.projectId, input.siteId, input.linkedBy],
    );
    return rows.length > 0;
  }
}
