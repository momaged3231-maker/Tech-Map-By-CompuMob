import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { CustomerSummary, SiteSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { UnitOfWork } from '../../../database/unit-of-work';
import { CustomerRepository } from '../infrastructure/customer.repository';
import { claimsFor, type RequestContext } from '../../../common/request-context';

/**
 * Every method follows the same shape: authorise, then run one transaction that
 * holds the change and its audit event. Nothing here talks to the pool directly,
 * so no query can escape the tenant context.
 */
@Injectable()
export class CustomerService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: CustomerRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: { includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<CustomerSummary>> {
    assertCan(context.role, 'customer', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listCustomers(client, context.tenantId, options),
    );
  }

  async find(context: RequestContext, customerId: string): Promise<CustomerSummary> {
    assertCan(context.role, 'customer', 'read');
    const found = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.findCustomer(client, context.tenantId, customerId),
    );
    if (!found) throw new NotFoundException('Customer not found');
    return found;
  }

  async create(context: RequestContext, name: string): Promise<CustomerSummary> {
    assertCan(context.role, 'customer', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const created = await this.repository.insertCustomer(client, {
        tenantId: context.tenantId,
        name,
        createdBy: context.userId,
      });
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'customer.created',
        targetType: 'customer',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name },
      });
      return created;
    });
  }

  async rename(context: RequestContext, customerId: string, name: string): Promise<CustomerSummary> {
    assertCan(context.role, 'customer', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const updated = await this.repository.renameCustomer(client, {
        tenantId: context.tenantId,
        customerId,
        name,
      });
      if (!updated) throw new NotFoundException('Customer not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'customer.renamed',
        targetType: 'customer',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { name: updated.name },
      });
      return updated;
    });
  }

  async listSites(context: RequestContext, customerId: string, includeArchived = false): Promise<SiteSummary[]> {
    assertCan(context.role, 'site', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listSites(client, context.tenantId, customerId, includeArchived),
    );
  }

  async createSite(context: RequestContext, customerId: string, name: string): Promise<SiteSummary> {
    assertCan(context.role, 'site', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      let created: SiteSummary;
      try {
        created = await this.repository.insertSite(client, {
          tenantId: context.tenantId,
          customerId,
          name,
          createdBy: context.userId,
        });
      } catch (error) {
        // 23503: the customer is not in this tenant, or does not exist.
        if ((error as { code?: string }).code === '23503') {
          throw new NotFoundException('Customer not found');
        }
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'site.created',
        targetType: 'site',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name, customerId },
      });
      return created;
    });
  }
}
