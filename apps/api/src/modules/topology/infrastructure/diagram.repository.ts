import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pagedQuery, type Paged, type PageQuery, type SortSpec } from '../../../common/pagination';
import type { DiagramEdgeSummary, DiagramNodeSummary, DiagramShape, DiagramSummary, EdgeKind } from '@techmap/contracts';

interface DiagramRow {
  id: string;
  site_id: string;
  name: string;
  description: string | null;
  created_at: Date;
}

interface NodeRow {
  id: string;
  diagram_id: string;
  asset_id: string | null;
  label: string;
  shape: DiagramShape;
  page_number: number;
  x: string | number;
  y: string | number;
}

interface EdgeRow {
  id: string;
  diagram_id: string;
  from_node_id: string;
  to_node_id: string;
  label: string | null;
  kind: EdgeKind;
  page_number: number;
}

const DIAGRAM_COLUMNS = 'id, site_id, name, description, created_at';
const NODE_COLUMNS = 'id, diagram_id, asset_id, label, shape, page_number, x, y';
/**
 * The lines of a diagram are the connections somebody already recorded.
 *
 * A node may name an asset, and a connection joins two assets. When both of a connection's
 * ends are placed on this diagram, that connection is the line between those two nodes.
 * The screen used to keep its own `diagram_edges` copy of the same fact, so a drawing could
 * show a cable the Connections screen did not have, and the two disagreed with no way to
 * tell which was right. Now there is one record and the drawing reads it.
 */
const EDGE_SQL = `
with ends as (
  select ce.connection_id,
         coalesce(ce.asset_id, i.asset_id) as asset_id,
         ce.position
    from connection_endpoints ce
    left join network_interfaces i
      on i.id = ce.interface_id and i.tenant_id = ce.tenant_id
   where ce.tenant_id = $1
),
placed as (
  select distinct on (n.asset_id) n.asset_id, n.id as node_id
    from diagram_nodes n
   where n.tenant_id = $1 and n.diagram_id = $2 and n.asset_id is not null
   order by n.asset_id, n.id
),
ranked as (
  select e.connection_id, e.asset_id,
         row_number() over (partition by e.connection_id order by e.position) as end_rank
    from (select distinct connection_id, asset_id, position from ends where asset_id is not null) e
),
first_end as (select connection_id, asset_id from ranked where end_rank = 1),
second_end as (select connection_id, asset_id from ranked where end_rank = 2)
select c.id,
       $2::uuid as diagram_id,
       a.node_id as from_node_id,
       b.node_id as to_node_id,
       c.label,
       c.kind,
       1 as page_number
  from connections c
  join first_end f on f.connection_id = c.id
  join second_end s on s.connection_id = c.id
  join placed a on a.asset_id = f.asset_id
  join placed b on b.asset_id = s.asset_id
 where c.tenant_id = $1
   and c.archived_at is null
   and a.node_id <> b.node_id
   and ($3::text is null or c.label ilike $3)
 order by c.created_at desc, c.id
 limit $4`;

function toDiagram(row: DiagramRow): DiagramSummary {
  return {
    id: row.id,
    siteId: row.site_id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at.toISOString(),
  };
}

function toNode(row: NodeRow): DiagramNodeSummary {
  return {
    id: row.id,
    diagramId: row.diagram_id,
    assetId: row.asset_id,
    label: row.label,
    shape: row.shape,
    pageNumber: row.page_number,
    x: Number(row.x),
    y: Number(row.y),
  };
}

function toEdge(row: EdgeRow): DiagramEdgeSummary {
  return {
    id: row.id,
    diagramId: row.diagram_id,
    fromNodeId: row.from_node_id,
    toNodeId: row.to_node_id,
    label: row.label,
    kind: row.kind,
    pageNumber: row.page_number,
  };
}

/** Sort allowlists for the diagram lists. */
export const DIAGRAM_SORTS: SortSpec = {
  columns: {
    name: { expr: 'name', cast: 'text' },
    createdAt: { expr: 'created_at', cast: 'timestamptz' },
  },
  default: 'createdAt',
  defaultDirection: 'desc',
};

export const NODE_SORTS: SortSpec = {
  columns: {
    label: { expr: 'label', cast: 'text' },
    pageNumber: { expr: 'page_number', cast: 'int' },
  },
  default: 'pageNumber',
  defaultDirection: 'asc',
};

export const EDGE_SORTS: SortSpec = {
  columns: {
    pageNumber: { expr: 'page_number', cast: 'int' },
    label: { expr: 'label', cast: 'text' },
  },
  default: 'pageNumber',
  defaultDirection: 'asc',
};

@Injectable()
export class DiagramRepository {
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

  async listDiagrams(
    client: PoolClient,
    tenantId: string,
    options: { siteId?: string | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DiagramSummary>> {
    return pagedQuery<DiagramRow, DiagramSummary>({
      client,
      select: DIAGRAM_COLUMNS,
      from: 'diagrams',
      where: ['tenant_id = $1', '($2::uuid is null or site_id = $2::uuid)'],
      values: [tenantId, options.siteId ?? null],
      page: options.page,
      search: { expr: 'name', value: options.search ?? null },
      map: toDiagram,
    });
  }

  async findDiagram(client: PoolClient, tenantId: string, diagramId: string): Promise<DiagramSummary | null> {
    const { rows } = await client.query<DiagramRow>(
      `select ${DIAGRAM_COLUMNS} from diagrams where tenant_id = $1 and id = $2`,
      [tenantId, diagramId],
    );
    const row = rows[0];
    return row ? toDiagram(row) : null;
  }

  async insertDiagram(
    client: PoolClient,
    input: { tenantId: string; siteId: string; name: string; description: string | null; createdBy: string },
  ): Promise<DiagramSummary> {
    const { rows } = await client.query<DiagramRow>(
      `insert into diagrams (tenant_id, site_id, name, description, created_by)
       values ($1, $2, $3, $4, $5) returning ${DIAGRAM_COLUMNS}`,
      [input.tenantId, input.siteId, input.name, input.description, input.createdBy],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toDiagram(row);
  }

  async updateDiagram(
    client: PoolClient,
    input: { tenantId: string; diagramId: string; name: string; description: string | null },
  ): Promise<DiagramSummary | null> {
    const { rows } = await client.query<DiagramRow>(
      `update diagrams set name = $3, description = $4
        where tenant_id = $1 and id = $2 returning ${DIAGRAM_COLUMNS}`,
      [input.tenantId, input.diagramId, input.name, input.description],
    );
    const row = rows[0];
    return row ? toDiagram(row) : null;
  }

  async listNodes(
    client: PoolClient,
    tenantId: string,
    options: { diagramId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DiagramNodeSummary>> {
    return pagedQuery<NodeRow, DiagramNodeSummary>({
      client,
      select: NODE_COLUMNS,
      from: 'diagram_nodes',
      where: ['tenant_id = $1', 'diagram_id = $2'],
      values: [tenantId, options.diagramId],
      page: options.page,
      search: { expr: 'label', value: options.search ?? null },
      map: toNode,
    });
  }

  async findNode(client: PoolClient, tenantId: string, nodeId: string): Promise<DiagramNodeSummary | null> {
    const { rows } = await client.query<NodeRow>(
      `select ${NODE_COLUMNS} from diagram_nodes where tenant_id = $1 and id = $2`,
      [tenantId, nodeId],
    );
    const row = rows[0];
    return row ? toNode(row) : null;
  }

  async insertNode(
    client: PoolClient,
    input: {
      tenantId: string;
      diagramId: string;
      assetId: string | null;
      label: string;
      shape: DiagramShape;
      pageNumber: number;
      x: number;
      y: number;
      createdBy: string;
    },
  ): Promise<DiagramNodeSummary> {
    const { rows } = await client.query<NodeRow>(
      `insert into diagram_nodes (tenant_id, diagram_id, asset_id, label, shape, page_number, x, y, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${NODE_COLUMNS}`,
      [
        input.tenantId,
        input.diagramId,
        input.assetId,
        input.label,
        input.shape,
        input.pageNumber,
        input.x,
        input.y,
        input.createdBy,
      ],
    );
    const row = rows[0];
    if (!row) throw new Error('Insert returned no row');
    return toNode(row);
  }

  async updateNode(
    client: PoolClient,
    input: {
      tenantId: string;
      nodeId: string;
      assetId: string | null;
      label: string;
      shape: DiagramShape;
      pageNumber: number;
      x: number;
      y: number;
    },
  ): Promise<DiagramNodeSummary | null> {
    const { rows } = await client.query<NodeRow>(
      `update diagram_nodes set asset_id = $3, label = $4, shape = $5, page_number = $6, x = $7, y = $8
        where tenant_id = $1 and id = $2 returning ${NODE_COLUMNS}`,
      [input.tenantId, input.nodeId, input.assetId, input.label, input.shape, input.pageNumber, input.x, input.y],
    );
    const row = rows[0];
    return row ? toNode(row) : null;
  }

  /**
   * The connections placed on this diagram, read from the connections themselves.
   *
   * Read-only on purpose: there is nothing here to create, relabel or delete, because the
   * record it shows belongs to the Connections screen and is edited there.
   */
  async listEdges(
    client: PoolClient,
    tenantId: string,
    options: { diagramId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DiagramEdgeSummary>> {
    const { rows } = await client.query<EdgeRow>(EDGE_SQL, [
      tenantId,
      options.diagramId,
      options.search ? `%${options.search}%` : null,
      options.page.limit,
    ]);
    return {
      data: rows.map(toEdge),
      page: { limit: options.page.limit, total: rows.length, nextCursor: null },
    };
  }
}
