import { ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { DeviceModelSummary, ManufacturerSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isForeignKeyViolation, isUniqueViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { CatalogRepository } from '../infrastructure/catalog.repository';

/** Manufacturers and device models: the reference data an asset points at. */
@Injectable()
export class CatalogService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: CatalogRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async listManufacturers(
    context: RequestContext,
    options: { search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<ManufacturerSummary>> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listManufacturers(client, context.tenantId, options),
    );
  }

  async createManufacturer(context: RequestContext, name: string): Promise<ManufacturerSummary> {
    assertCan(context.role, 'asset', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      let created: ManufacturerSummary;
      try {
        created = await this.repository.insertManufacturer(client, {
          tenantId: context.tenantId,
          name,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That manufacturer already exists', code: 'MANUFACTURER_TAKEN' });
        }
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'manufacturer.created',
        targetType: 'manufacturer',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name },
      });
      return created;
    });
  }

  async listDeviceModels(
    context: RequestContext,
    options: { manufacturerId?: string | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<DeviceModelSummary>> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listDeviceModels(client, context.tenantId, options),
    );
  }

  async createDeviceModel(
    context: RequestContext,
    input: { manufacturerId: string; name: string },
  ): Promise<DeviceModelSummary> {
    assertCan(context.role, 'asset', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      let created: DeviceModelSummary;
      try {
        created = await this.repository.insertDeviceModel(client, {
          tenantId: context.tenantId,
          manufacturerId: input.manufacturerId,
          name: input.name,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Manufacturer not found');
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That model already exists for this manufacturer', code: 'MODEL_TAKEN' });
        }
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'device_model.created',
        targetType: 'device_model',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name, manufacturerId: created.manufacturerId },
      });
      return created;
    });
  }
}
