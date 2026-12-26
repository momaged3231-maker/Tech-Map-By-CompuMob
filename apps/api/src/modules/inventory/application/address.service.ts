import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AddressSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import {
  isForeignKeyViolation,
  isInvalidTextRepresentation,
  isUniqueViolation,
} from '../../../common/pg-errors';
import type { PageQuery, Paged } from '../../../common/pagination';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { InterfaceRepository } from '../infrastructure/interface.repository';

function addressInvalid(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    message: 'That is not a valid IPv4 or IPv6 address',
    code: 'ADDRESS_INVALID',
  });
}

/**
 * Addresses on an interface (D-06, D-07). An address is a record that the
 * interface is configured with it, not evidence that anything is reachable: the
 * schema has no liveness column, and none is invented here.
 */
@Injectable()
export class AddressService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: InterfaceRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(context: RequestContext, interfaceId: string, page: PageQuery): Promise<Paged<AddressSummary>> {
    assertCan(context.role, 'address', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listAddresses(client, context.tenantId, interfaceId, page),
    );
  }

  async create(
    context: RequestContext,
    input: { interfaceId: string; address: string; isPrimary: boolean; acknowledgeConflict?: boolean },
  ): Promise<AddressSummary> {
    assertCan(context.role, 'address', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.findInterface(client, context.tenantId, input.interfaceId))) {
        throw new NotFoundException('Interface not found');
      }

      // An address is one place. If another interface already has it, the person recording
      // it is told which one, and has to say so explicitly to record the duplicate.
      const others = await this.repository.otherClaims(client, {
        tenantId: context.tenantId,
        address: input.address,
        exceptInterfaceId: input.interfaceId,
      });
      if (others.length > 0 && input.acknowledgeConflict !== true) {
        const [first] = others;
        throw new ConflictException({
          code: 'ADDRESS_IN_USE',
          message: `${input.address} is already recorded on ${first?.assetTag} ${first?.assetName} (${first?.interfaceName}).`,
          conflicts: others,
        });
      }

      let created: AddressSummary;
      try {
        created = await this.repository.insertAddress(client, {
          tenantId: context.tenantId,
          interfaceId: input.interfaceId,
          address: input.address,
          isPrimary: input.isPrimary,
          createdBy: context.userId,
          acknowledgedConflict: others.length > 0,
        });
      } catch (error) {
        if (isInvalidTextRepresentation(error)) throw addressInvalid();
        if (isForeignKeyViolation(error)) throw new NotFoundException('Interface not found');
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That address is already on this interface', code: 'ADDRESS_TAKEN' });
        }
        throw error;
      }

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'address.created',
        targetType: 'interface_address',
        targetId: created.id,
        requestId: context.requestId,
        metadata: {
          interfaceId: created.interfaceId,
          address: created.address,
          family: created.family,
          // Recorded on purpose, so "who duplicated this address" has an answer later.
          ...(others.length > 0 ? { conflictAcknowledged: true, conflictsWith: others } : {}),
        },
      });
      return created;
    });
  }

  async update(
    context: RequestContext,
    addressId: string,
    changes: { address?: string; isPrimary?: boolean },
  ): Promise<AddressSummary> {
    assertCan(context.role, 'address', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findAddress(client, context.tenantId, addressId);
      if (!current) throw new NotFoundException('Address not found');

      if (changes.address !== undefined && changes.address !== current.address) {
        const others = await this.repository.otherClaims(client, {
          tenantId: context.tenantId,
          address: changes.address,
          exceptInterfaceId: current.interfaceId,
        });
        if (others.length > 0) {
          const [first] = others;
          throw new ConflictException({
            code: 'ADDRESS_IN_USE',
            message: `${changes.address} is already recorded on ${first?.assetTag} ${first?.assetName} (${first?.interfaceName}).`,
            conflicts: others,
          });
        }
      }

      let updated: AddressSummary | null;
      try {
        updated = await this.repository.updateAddress(client, {
          tenantId: context.tenantId,
          addressId,
          address: changes.address ?? current.address,
          isPrimary: changes.isPrimary ?? current.isPrimary,
        });
      } catch (error) {
        if (isInvalidTextRepresentation(error)) throw addressInvalid();
        if (isUniqueViolation(error)) {
          throw new ConflictException({ message: 'That address is already on this interface', code: 'ADDRESS_TAKEN' });
        }
        throw error;
      }
      if (!updated) throw new NotFoundException('Address not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'address.updated',
        targetType: 'interface_address',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { interfaceId: updated.interfaceId, address: updated.address, isPrimary: updated.isPrimary },
      });
      return updated;
    });
  }
  /**
   * One address, scoped to the caller's tenant and role. A record outside this
   * tenant is a 404 rather than a 403: a 403 would confirm that the record exists
   * somewhere, which is the one thing a tenant boundary must not leak.
   */
  async find(context: RequestContext, addressId: string): Promise<AddressSummary> {
    assertCan(context.role, 'address', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findAddress(client, context.tenantId, addressId),
    );
    if (!found) throw new NotFoundException('Address not found');
    return found;
  }

}
