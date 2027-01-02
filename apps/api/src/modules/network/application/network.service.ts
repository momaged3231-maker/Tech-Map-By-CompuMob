import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import { randomUUID } from 'node:crypto';
import type {
  ConnectionEndpointInput,
  ConnectionEndpointSummary,
  ConnectionKind,
  ConnectionSummary,
  NetworkKind,
  NetworkSummary,
  SegmentMemberSummary,
  SegmentSummary,
  VlanSummary,
} from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import {
  isCheckViolation,
  isForeignKeyViolation,
  isInvalidTextRepresentation,
  isUniqueViolation,
} from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { NetworkRepository } from '../infrastructure/network.repository';

function invalid(code: string, message: string): UnprocessableEntityException {
  return new UnprocessableEntityException({ message, code });
}

function conflict(code: string, message: string): ConflictException {
  return new ConflictException({ message, code });
}

/**
 * Networks, segments, VLANs and connections (PRD-NET-001 to 007).
 *
 * The two "exactly one target" shapes (a segment member, a connection endpoint)
 * are checked here as well as in the database, because the caller deserves a 400
 * rather than a constraint error. Provenance is never accepted from the client:
 * everything a tenant request writes is documentation.
 */
@Injectable()
export class NetworkService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: NetworkRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async listVlans(
    context: RequestContext,
    options: { siteId?: string | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<VlanSummary>> {
    assertCan(context.role, 'vlan', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listVlans(client, context.tenantId, options),
    );
  }

  async createVlan(
    context: RequestContext,
    input: { siteId: string; vlanNumber: number; name: string; description: string | null },
  ): Promise<VlanSummary> {
    assertCan(context.role, 'vlan', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.siteExists(client, context.tenantId, input.siteId))) {
        throw new NotFoundException('Site not found');
      }
      let created: VlanSummary;
      try {
        created = await this.repository.insertVlan(client, {
          tenantId: context.tenantId,
          ...input,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('VLAN_NUMBER_TAKEN', 'That VLAN number is already used on this site');
        if (isCheckViolation(error)) throw invalid('VLAN_INVALID', 'VLAN numbers run from 1 to 4094');
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'vlan.created',
        targetType: 'vlan',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { siteId: created.siteId, vlanNumber: created.vlanNumber, name: created.name },
      });
      return created;
    });
  }

  async updateVlan(
    context: RequestContext,
    vlanId: string,
    changes: { vlanNumber?: number; name?: string; description?: string | null },
  ): Promise<VlanSummary> {
    assertCan(context.role, 'vlan', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findVlan(client, context.tenantId, vlanId);
      if (!current) throw new NotFoundException('VLAN not found');
      let updated: VlanSummary | null;
      try {
        updated = await this.repository.updateVlan(client, {
          tenantId: context.tenantId,
          vlanId,
          vlanNumber: changes.vlanNumber ?? current.vlanNumber,
          name: changes.name ?? current.name,
          description: changes.description === undefined ? current.description : changes.description,
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('VLAN_NUMBER_TAKEN', 'That VLAN number is already used on this site');
        if (isCheckViolation(error)) throw invalid('VLAN_INVALID', 'VLAN numbers run from 1 to 4094');
        throw error;
      }
      if (!updated) throw new NotFoundException('VLAN not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'vlan.updated',
        targetType: 'vlan',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { vlanNumber: updated.vlanNumber, name: updated.name },
      });
      return updated;
    });
  }

  async listNetworks(
    context: RequestContext,
    options: { siteId?: string | undefined; includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<NetworkSummary>> {
    assertCan(context.role, 'network', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listNetworks(client, context.tenantId, options),
    );
  }

  async createNetwork(
    context: RequestContext,
    input: { siteId: string | null; name: string; kind: NetworkKind; description: string | null },
  ): Promise<NetworkSummary> {
    assertCan(context.role, 'network', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (input.siteId && !(await this.repository.siteExists(client, context.tenantId, input.siteId))) {
        throw new NotFoundException('Site not found');
      }
      let created: NetworkSummary;
      try {
        created = await this.repository.insertNetwork(client, {
          tenantId: context.tenantId,
          ...input,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Site not found');
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'network.created',
        targetType: 'network',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name, kind: created.kind, siteId: created.siteId },
      });
      return created;
    });
  }

  async updateNetwork(
    context: RequestContext,
    networkId: string,
    changes: { name?: string; kind?: NetworkKind; description?: string | null },
  ): Promise<NetworkSummary> {
    assertCan(context.role, 'network', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findNetwork(client, context.tenantId, networkId);
      if (!current) throw new NotFoundException('Network not found');
      const updated = await this.repository.updateNetwork(client, {
        tenantId: context.tenantId,
        networkId,
        name: changes.name ?? current.name,
        kind: changes.kind ?? current.kind,
        description: changes.description === undefined ? current.description : changes.description,
      });
      if (!updated) throw new NotFoundException('Network not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'network.updated',
        targetType: 'network',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { name: updated.name, kind: updated.kind },
      });
      return updated;
    });
  }

  async listSegments(
    context: RequestContext,
    options: { networkId: string; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<SegmentSummary>> {
    assertCan(context.role, 'network', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listSegments(client, context.tenantId, options),
    );
  }

  async createSegment(
    context: RequestContext,
    input: { networkId: string; cidr: string; name: string; gateway: string | null; vlanId: string | null },
  ): Promise<SegmentSummary> {
    assertCan(context.role, 'network', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const network = await this.repository.findNetwork(client, context.tenantId, input.networkId);
      if (!network) throw new NotFoundException('Network not found');
      await this.assertVlanFits(client, context.tenantId, input.vlanId, network.siteId);

      let created: SegmentSummary;
      try {
        created = await this.repository.insertSegment(client, {
          tenantId: context.tenantId,
          ...input,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isInvalidTextRepresentation(error)) throw invalid('SEGMENT_CIDR_INVALID', 'That is not a valid subnet');
        if (isUniqueViolation(error)) throw conflict('SEGMENT_CIDR_TAKEN', 'That subnet is already in this network');
        if (isForeignKeyViolation(error)) throw new NotFoundException('Network or VLAN not found');
        if (isCheckViolation(error)) {
          throw invalid('SEGMENT_INVALID', 'The gateway must be an address inside the subnet and of the same family');
        }
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'network_segment.created',
        targetType: 'network_segment',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { networkId: created.networkId, cidr: created.cidr, vlanId: created.vlanId },
      });
      return created;
    });
  }

  async updateSegment(
    context: RequestContext,
    segmentId: string,
    changes: { cidr?: string; name?: string; gateway?: string | null; vlanId?: string | null },
  ): Promise<SegmentSummary> {
    assertCan(context.role, 'network', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findSegment(client, context.tenantId, segmentId);
      if (!current) throw new NotFoundException('Segment not found');
      const network = await this.repository.findNetwork(client, context.tenantId, current.networkId);
      const vlanId = changes.vlanId === undefined ? current.vlanId : changes.vlanId;
      await this.assertVlanFits(client, context.tenantId, vlanId, network?.siteId ?? null);

      let updated: SegmentSummary | null;
      try {
        updated = await this.repository.updateSegment(client, {
          tenantId: context.tenantId,
          segmentId,
          cidr: changes.cidr ?? current.cidr,
          name: changes.name ?? current.name,
          gateway: changes.gateway === undefined ? current.gateway : changes.gateway,
          vlanId,
        });
      } catch (error) {
        if (isInvalidTextRepresentation(error)) throw invalid('SEGMENT_CIDR_INVALID', 'That is not a valid subnet');
        if (isUniqueViolation(error)) throw conflict('SEGMENT_CIDR_TAKEN', 'That subnet is already in this network');
        if (isForeignKeyViolation(error)) throw new NotFoundException('VLAN not found');
        if (isCheckViolation(error)) {
          throw invalid('SEGMENT_INVALID', 'The gateway must be an address inside the subnet and of the same family');
        }
        throw error;
      }
      if (!updated) throw new NotFoundException('Segment not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'network_segment.updated',
        targetType: 'network_segment',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { cidr: updated.cidr, vlanId: updated.vlanId },
      });
      return updated;
    });
  }

  private async assertVlanFits(
    client: Parameters<NetworkRepository['findVlan']>[0],
    tenantId: string,
    vlanId: string | null,
    networkSiteId: string | null,
  ): Promise<void> {
    if (!vlanId) return;
    const vlan = await this.repository.findVlan(client, tenantId, vlanId);
    if (!vlan) throw new NotFoundException('VLAN not found');
    if (networkSiteId && vlan.siteId !== networkSiteId) {
      throw invalid('VLAN_SITE_MISMATCH', 'That VLAN belongs to another site');
    }
  }

  async listMembers(
    context: RequestContext,
    segmentId: string,
    page: PageQuery,
  ): Promise<Paged<SegmentMemberSummary>> {
    assertCan(context.role, 'network', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listMembers(client, context.tenantId, segmentId, page),
    );
  }

  async addMember(
    context: RequestContext,
    input: { segmentId: string; interfaceId: string | null; assetId: string | null },
  ): Promise<SegmentMemberSummary> {
    assertCan(context.role, 'network', 'update');
    if ((input.interfaceId === null) === (input.assetId === null)) {
      throw new BadRequestException({ message: 'A member is an interface or an asset, not both', code: 'MEMBER_TARGET_INVALID' });
    }
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.findSegment(client, context.tenantId, input.segmentId))) {
        throw new NotFoundException('Segment not found');
      }
      const targetExists = input.interfaceId
        ? await this.repository.interfaceExists(client, context.tenantId, input.interfaceId)
        : await this.repository.assetExists(client, context.tenantId, input.assetId as string);
      if (!targetExists) throw new NotFoundException(input.interfaceId ? 'Interface not found' : 'Asset not found');

      let created: SegmentMemberSummary;
      try {
        created = await this.repository.insertMember(client, {
          tenantId: context.tenantId,
          segmentId: input.segmentId,
          interfaceId: input.interfaceId,
          assetId: input.assetId,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('MEMBER_ALREADY_ADDED', 'That is already in this segment');
        if (isForeignKeyViolation(error)) throw new NotFoundException('Interface or asset not found');
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'segment_member.added',
        targetType: 'network_segment',
        targetId: input.segmentId,
        requestId: context.requestId,
        metadata: { interfaceId: created.interfaceId, assetId: created.assetId },
      });
      return created;
    });
  }

  async listConnections(
    context: RequestContext,
    options: {
      siteId?: string | undefined;
      assetId?: string | undefined;
      includeArchived?: boolean | undefined;
      search?: string | null | undefined;
      page: PageQuery;
    },
  ): Promise<Paged<ConnectionSummary>> {
    assertCan(context.role, 'connection', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listConnections(client, context.tenantId, options),
    );
  }

  /**
   * A connection is created with its ends together, so it can never exist with
   * fewer than two of them: there is no delete path to remove one later.
   */
  async createConnection(
    context: RequestContext,
    input: { kind: ConnectionKind; label: string | null; notes: string | null; endpoints: ConnectionEndpointInput[] },
  ): Promise<ConnectionSummary> {
    assertCan(context.role, 'connection', 'create');
    if (input.endpoints.length !== 2) {
      throw new BadRequestException({ message: 'A connection needs exactly two ends', code: 'CONNECTION_ENDPOINTS_INVALID' });
    }
    for (const endpoint of input.endpoints) {
      if ((endpoint.interfaceId ?? null) === null && (endpoint.assetId ?? null) === null) {
        throw new BadRequestException({ message: 'Each end is an interface or an asset', code: 'CONNECTION_ENDPOINTS_INVALID' });
      }
      if ((endpoint.interfaceId ?? null) !== null && (endpoint.assetId ?? null) !== null) {
        throw new BadRequestException({ message: 'Each end is an interface or an asset, not both', code: 'CONNECTION_ENDPOINTS_INVALID' });
      }
    }

    const connectionId = randomUUID();
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      for (const endpoint of input.endpoints) {
        const exists = endpoint.interfaceId
          ? await this.repository.interfaceExists(client, context.tenantId, endpoint.interfaceId)
          : await this.repository.assetExists(client, context.tenantId, endpoint.assetId as string);
        if (!exists) throw new NotFoundException(endpoint.interfaceId ? 'Interface not found' : 'Asset not found');
      }

      await this.repository.insertConnection(client, {
        id: connectionId,
        tenantId: context.tenantId,
        kind: input.kind,
        label: input.label,
        notes: input.notes,
        createdBy: context.userId,
      });

      const endpoints: ConnectionEndpointSummary[] = [];
      try {
        for (const [index, endpoint] of input.endpoints.entries()) {
          endpoints.push(
            await this.repository.insertEndpoint(client, {
              tenantId: context.tenantId,
              connectionId,
              position: index + 1,
              interfaceId: endpoint.interfaceId ?? null,
              assetId: endpoint.assetId ?? null,
              createdBy: context.userId,
            }),
          );
        }
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict('CONNECTION_ENDPOINT_TAKEN', 'That end is already used');
        if (isForeignKeyViolation(error)) throw new NotFoundException('Interface or asset not found');
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'connection.created',
        targetType: 'connection',
        targetId: connectionId,
        requestId: context.requestId,
        metadata: {
          kind: input.kind,
          endpoints: endpoints.map((endpoint) => ({
            position: endpoint.position,
            interfaceId: endpoint.interfaceId,
            assetId: endpoint.assetId,
          })),
        },
      });

      return {
        id: connectionId,
        kind: input.kind,
        label: input.label,
        notes: input.notes,
        provenance: 'documented' as const,
        archivedAt: null,
        endpoints,
      };
    });
  }

  async updateConnection(
    context: RequestContext,
    connectionId: string,
    changes: { kind?: ConnectionKind; label?: string | null; notes?: string | null },
  ): Promise<ConnectionSummary> {
    assertCan(context.role, 'connection', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findConnection(client, context.tenantId, connectionId);
      if (!current) throw new NotFoundException('Connection not found');
      const updated = await this.repository.updateConnection(client, {
        tenantId: context.tenantId,
        connectionId,
        kind: changes.kind ?? current.kind,
        label: changes.label === undefined ? current.label : changes.label,
        notes: changes.notes === undefined ? current.notes : changes.notes,
      });
      if (!updated) throw new NotFoundException('Connection not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'connection.updated',
        targetType: 'connection',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { kind: updated.kind, label: updated.label },
      });
      return updated;
    });
  }
  /**
   * One network, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findNetwork(context: RequestContext, networkId: string): Promise<NetworkSummary> {
    assertCan(context.role, 'network', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findNetwork(client, context.tenantId, networkId),
    );
    if (!found) throw new NotFoundException('Network not found');
    return found;
  }

  /**
   * One vlan, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findVlan(context: RequestContext, vlanId: string): Promise<VlanSummary> {
    assertCan(context.role, 'vlan', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findVlan(client, context.tenantId, vlanId),
    );
    if (!found) throw new NotFoundException('VLAN not found');
    return found;
  }

  /**
   * One segment, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findSegment(context: RequestContext, segmentId: string): Promise<SegmentSummary> {
    assertCan(context.role, 'network', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findSegment(client, context.tenantId, segmentId),
    );
    if (!found) throw new NotFoundException('Segment not found');
    return found;
  }

  /**
   * One connection, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async findConnection(context: RequestContext, connectionId: string): Promise<ConnectionSummary> {
    assertCan(context.role, 'connection', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findConnection(client, context.tenantId, connectionId),
    );
    if (!found) throw new NotFoundException('Connection not found');
    return found;
  }

}
