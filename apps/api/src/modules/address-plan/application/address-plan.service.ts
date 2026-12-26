import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { buildAddressPlan, type AddressPlan } from '../../network/application/address-plan';
import { AddressPlanRepository } from '../infrastructure/address-plan.repository';

/**
 * The address plan of a segment: every address in the block, and what is in the way of using
 * it.
 *
 * Reading it is address:read, the same permission that lets someone see the addresses it is
 * built from: a plan that showed what is free without showing who holds what would be a
 * worse version of the addresses screen.
 */
@Injectable()
export class AddressPlanService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: AddressPlanRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async plan(context: RequestContext, segmentId: string): Promise<AddressPlan & { segment: { id: string; name: string; networkId: string } }> {
    assertCan(context.role, 'address', 'read');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const segment = await this.repository.segment(client, context.tenantId, segmentId);
      if (!segment) throw new NotFoundException('Subnet not found');

      const recorded = await this.repository.recorded(client, context.tenantId, segment);
      const plan = buildAddressPlan({ cidr: segment.cidr, gateway: segment.gateway, recorded });

      return { ...plan, segment: { id: segment.id, name: segment.name, networkId: segment.networkId } };
    });
  }
}
