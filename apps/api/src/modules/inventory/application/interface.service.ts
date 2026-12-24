import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { InterfaceKind, InterfaceSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import type { PageQuery, Paged } from '../../../common/pagination';
import { isCheckViolation, isForeignKeyViolation, isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { InterfaceRepository } from '../infrastructure/interface.repository';

function interfaceRejected(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    message: 'The interface data is not valid (check the MAC address format)',
    code: 'INTERFACE_INVALID',
  });
}

@Injectable()
export class InterfaceService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: InterfaceRepository,
    private readonly assets: AssetRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(context: RequestContext, assetId: string, page: PageQuery): Promise<Paged<InterfaceSummary>> {
    assertCan(context.role, 'interface', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listInterfaces(client, context.tenantId, assetId, page),
    );
  }

  async create(
    context: RequestContext,
    input: { assetId: string; name: string; macAddress: string | null; kind: InterfaceKind },
  ): Promise<InterfaceSummary> {
    assertCan(context.role, 'interface', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.assets.findAsset(client, context.tenantId, input.assetId))) {
        throw new NotFoundException('Asset not found');
      }

      let created: InterfaceSummary;
      try {
        created = await this.repository.insertInterface(client, {
          tenantId: context.tenantId,
          ...input,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Asset not found');
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That interface name is already used on this asset', code: 'INTERFACE_NAME_TAKEN' });
        }
        if (isCheckViolation(error)) throw interfaceRejected();
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'interface.created',
        targetType: 'interface',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { assetId: created.assetId, name: created.name, kind: created.kind },
      });
      return created;
    });
  }

  async update(
    context: RequestContext,
    interfaceId: string,
    changes: { name?: string; macAddress?: string | null; kind?: InterfaceKind },
  ): Promise<InterfaceSummary> {
    assertCan(context.role, 'interface', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findInterface(client, context.tenantId, interfaceId);
      if (!current) throw new NotFoundException('Interface not found');

      let updated: InterfaceSummary | null;
      try {
        updated = await this.repository.updateInterface(client, {
          tenantId: context.tenantId,
          interfaceId,
          name: changes.name ?? current.name,
          macAddress: changes.macAddress === undefined ? current.macAddress : changes.macAddress,
          kind: changes.kind ?? current.kind,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That interface name is already used on this asset', code: 'INTERFACE_NAME_TAKEN' });
        }
        if (isCheckViolation(error)) throw interfaceRejected();
        throw error;
      }
      if (!updated) throw new NotFoundException('Interface not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'interface.updated',
        targetType: 'interface',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { assetId: updated.assetId, name: updated.name },
      });
      return updated;
    });
  }
  /**
   * One interface, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async find(context: RequestContext, interfaceId: string): Promise<InterfaceSummary> {
    assertCan(context.role, 'interface', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findInterface(client, context.tenantId, interfaceId),
    );
    if (!found) throw new NotFoundException('Interface not found');
    return found;
  }

}
