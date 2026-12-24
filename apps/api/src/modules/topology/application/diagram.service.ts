import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { DiagramEdgeSummary, DiagramNodeSummary, DiagramShape, DiagramSummary, EdgeKind } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isCheckViolation, isForeignKeyViolation, isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { DiagramRepository } from '../infrastructure/diagram.repository';

function unprocessable(code: string, message: string): UnprocessableEntityException {
  return new UnprocessableEntityException({ message, code });
}

/**
 * Diagrams, their nodes and their edges (PRD-DWG-003 to 005).
 *
 * Documented-only: the tables admit nothing but `documented` provenance, so a
 * node cannot claim to be an observation. A node may point at a canonical asset,
 * which is what keeps the diagram from becoming a second asset database.
 */
@Injectable()
export class DiagramService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: DiagramRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async listDiagrams(
    context: RequestContext,
    options: { siteId?: string | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DiagramSummary>> {
    assertCan(context.role, 'diagram', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listDiagrams(client, context.tenantId, options),
    );
  }

  async createDiagram(
    context: RequestContext,
    input: { siteId: string; name: string; description: string | null },
  ): Promise<DiagramSummary> {
    assertCan(context.role, 'diagram', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.siteExists(client, context.tenantId, input.siteId))) {
        throw new NotFoundException('Site not found');
      }
      const created = await this.repository.insertDiagram(client, {
        tenantId: context.tenantId,
        siteId: input.siteId,
        name: input.name,
        description: input.description,
        createdBy: context.userId,
      });
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'diagram.created',
        targetType: 'diagram',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name, siteId: created.siteId },
      });
      return created;
    });
  }

  async updateDiagram(
    context: RequestContext,
    diagramId: string,
    changes: { name?: string; description?: string | null },
  ): Promise<DiagramSummary> {
    assertCan(context.role, 'diagram', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findDiagram(client, context.tenantId, diagramId);
      if (!current) throw new NotFoundException('Diagram not found');
      const updated = await this.repository.updateDiagram(client, {
        tenantId: context.tenantId,
        diagramId,
        name: changes.name ?? current.name,
        description: changes.description === undefined ? current.description : changes.description,
      });
      if (!updated) throw new NotFoundException('Diagram not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'diagram.updated',
        targetType: 'diagram',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { name: updated.name },
      });
      return updated;
    });
  }

  async listNodes(
    context: RequestContext,
    options: { diagramId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DiagramNodeSummary>> {
    assertCan(context.role, 'diagram', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listNodes(client, context.tenantId, options),
    );
  }

  async createNode(
    context: RequestContext,
    input: {
      diagramId: string;
      assetId: string | null;
      label: string;
      shape: DiagramShape;
      pageNumber: number;
      x: number;
      y: number;
    },
  ): Promise<DiagramNodeSummary> {
    assertCan(context.role, 'diagram', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const diagram = await this.repository.findDiagram(client, context.tenantId, input.diagramId);
      if (!diagram) throw new NotFoundException('Diagram not found');

      if (input.assetId) {
        const assetSite = await this.repository.assetSite(client, context.tenantId, input.assetId);
        if (!assetSite) throw new NotFoundException('Asset not found');
        if (assetSite !== diagram.siteId) {
          throw unprocessable('ASSET_NOT_IN_SITE', 'That asset belongs to another site');
        }
      }

      let created: DiagramNodeSummary;
      try {
        created = await this.repository.insertNode(client, {
          tenantId: context.tenantId,
          ...input,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Diagram or asset not found');
        if (isCheckViolation(error)) throw unprocessable('NODE_INVALID', 'The node data is not valid');
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'diagram_node.created',
        targetType: 'diagram_node',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { diagramId: created.diagramId, label: created.label, assetId: created.assetId },
      });
      return created;
    });
  }

  async updateNode(
    context: RequestContext,
    nodeId: string,
    changes: {
      assetId?: string | null;
      label?: string;
      shape?: DiagramShape;
      pageNumber?: number;
      x?: number;
      y?: number;
    },
  ): Promise<DiagramNodeSummary> {
    assertCan(context.role, 'diagram', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findNode(client, context.tenantId, nodeId);
      if (!current) throw new NotFoundException('Node not found');

      const assetId = changes.assetId === undefined ? current.assetId : changes.assetId;
      if (assetId && assetId !== current.assetId) {
        const diagram = await this.repository.findDiagram(client, context.tenantId, current.diagramId);
        const assetSite = await this.repository.assetSite(client, context.tenantId, assetId);
        if (!assetSite) throw new NotFoundException('Asset not found');
        if (diagram && assetSite !== diagram.siteId) {
          throw unprocessable('ASSET_NOT_IN_SITE', 'That asset belongs to another site');
        }
      }

      let updated: DiagramNodeSummary | null;
      try {
        updated = await this.repository.updateNode(client, {
          tenantId: context.tenantId,
          nodeId,
          assetId,
          label: changes.label ?? current.label,
          shape: changes.shape ?? current.shape,
          pageNumber: changes.pageNumber ?? current.pageNumber,
          x: changes.x ?? current.x,
          y: changes.y ?? current.y,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Asset not found');
        if (isCheckViolation(error)) throw unprocessable('NODE_INVALID', 'The node data is not valid');
        throw error;
      }
      if (!updated) throw new NotFoundException('Node not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'diagram_node.updated',
        targetType: 'diagram_node',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { diagramId: updated.diagramId, label: updated.label },
      });
      return updated;
    });
  }

  async listEdges(
    context: RequestContext,
    options: { diagramId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DiagramEdgeSummary>> {
    assertCan(context.role, 'diagram', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listEdges(client, context.tenantId, options),
    );
  }

  async createEdge(
    context: RequestContext,
    input: {
      diagramId: string;
      fromNodeId: string;
      toNodeId: string;
      label: string | null;
      kind: EdgeKind;
      pageNumber: number;
    },
  ): Promise<DiagramEdgeSummary> {
    assertCan(context.role, 'diagram', 'create');
    if (input.fromNodeId === input.toNodeId) {
      throw unprocessable('EDGE_SELF_LOOP', 'An edge needs two different nodes');
    }
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const diagram = await this.repository.findDiagram(client, context.tenantId, input.diagramId);
      if (!diagram) throw new NotFoundException('Diagram not found');

      const from = await this.repository.findNode(client, context.tenantId, input.fromNodeId);
      const to = await this.repository.findNode(client, context.tenantId, input.toNodeId);
      if (!from || !to || from.diagramId !== input.diagramId || to.diagramId !== input.diagramId) {
        throw unprocessable('EDGE_ENDPOINT_INVALID', 'Both endpoints must be nodes of this diagram');
      }

      let created: DiagramEdgeSummary;
      try {
        created = await this.repository.insertEdge(client, {
          tenantId: context.tenantId,
          ...input,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That connection already exists', code: 'EDGE_ALREADY_EXISTS' });
        }
        if (isForeignKeyViolation(error)) {
          throw unprocessable('EDGE_ENDPOINT_INVALID', 'Both endpoints must be nodes of this diagram');
        }
        if (isCheckViolation(error)) throw unprocessable('EDGE_INVALID', 'The connection data is not valid');
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'diagram_edge.created',
        targetType: 'diagram_edge',
        targetId: created.id,
        requestId: context.requestId,
        metadata: {
          diagramId: created.diagramId,
          fromNodeId: created.fromNodeId,
          toNodeId: created.toNodeId,
          kind: created.kind,
        },
      });
      return created;
    });
  }

  async updateEdge(
    context: RequestContext,
    edgeId: string,
    changes: { label?: string | null; kind?: EdgeKind; pageNumber?: number },
  ): Promise<DiagramEdgeSummary> {
    assertCan(context.role, 'diagram', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findEdge(client, context.tenantId, edgeId);
      if (!current) throw new NotFoundException('Connection not found');

      let updated: DiagramEdgeSummary | null;
      try {
        updated = await this.repository.updateEdge(client, {
          tenantId: context.tenantId,
          edgeId,
          label: changes.label === undefined ? current.label : changes.label,
          kind: changes.kind ?? current.kind,
          pageNumber: changes.pageNumber ?? current.pageNumber,
        });
      } catch (error) {
        if (isCheckViolation(error)) throw unprocessable('EDGE_INVALID', 'The connection data is not valid');
        throw error;
      }
      if (!updated) throw new NotFoundException('Connection not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'diagram_edge.updated',
        targetType: 'diagram_edge',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { diagramId: updated.diagramId, kind: updated.kind },
      });
      return updated;
    });
  }
  /**
   * One diagram, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findDiagram(context: RequestContext, diagramId: string): Promise<DiagramSummary> {
    assertCan(context.role, 'diagram', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findDiagram(client, context.tenantId, diagramId),
    );
    if (!found) throw new NotFoundException('Diagram not found');
    return found;
  }

  /**
   * One node, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findNode(context: RequestContext, nodeId: string): Promise<DiagramNodeSummary> {
    assertCan(context.role, 'diagram', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findNode(client, context.tenantId, nodeId),
    );
    if (!found) throw new NotFoundException('Node not found');
    return found;
  }

  /**
   * One edge, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findEdge(context: RequestContext, edgeId: string): Promise<DiagramEdgeSummary> {
    assertCan(context.role, 'diagram', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findEdge(client, context.tenantId, edgeId),
    );
    if (!found) throw new NotFoundException('Edge not found');
    return found;
  }

}
