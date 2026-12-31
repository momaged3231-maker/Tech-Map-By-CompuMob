import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { CustomerSummary, SiteSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { UnitOfWork } from '../../../database/unit-of-work';
import { CustomerRepository } from '../infrastructure/customer.repository';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { coordinatesFrom } from './geo';

/** What a person can put on a customer, beyond its name. */
export interface CustomerContact {
  mobile?: string | null;
  locationText?: string | null;
}

/** Trimmed, with empty strings stored as null: "cleared" and "never filled" are the same thing. */
function clean(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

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

  async create(context: RequestContext, name: string, contact: CustomerContact = {}): Promise<CustomerSummary> {
    assertCan(context.role, 'customer', 'create');
    const locationText = clean(contact.locationText);
    // The coordinates are read from what was pasted, so the map opens without any Google key.
    const coordinates = coordinatesFrom(locationText);
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const created = await this.repository.insertCustomer(client, {
        tenantId: context.tenantId,
        name,
        createdBy: context.userId,
        mobile: clean(contact.mobile),
        locationText,
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
      });
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'customer.created',
        targetType: 'customer',
        targetId: created.id,
        requestId: context.requestId,
        metadata: {
          name: created.name,
          mobile: created.mobile !== null,
          location: created.locationText !== null,
          coordinates: created.latitude !== null,
        },
      });
      return created;
    });
  }

  /**
   * Changes the name, the mobile, the location, or any of them.
   *
   * One endpoint, because they are one record and a person edits it in one place. A field
   * that is absent is left alone; a field sent as null or blank is cleared, which is how
   * somebody removes a number they no longer want on file.
   */
  async update(
    context: RequestContext,
    customerId: string,
    input: { name?: string | undefined } & CustomerContact,
  ): Promise<CustomerSummary> {
    assertCan(context.role, 'customer', 'update');
    const touchesLocation = input.locationText !== undefined;
    const locationText = touchesLocation ? clean(input.locationText) : undefined;
    const coordinates = touchesLocation ? coordinatesFrom(locationText) : null;

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const updated = await this.repository.updateCustomer(client, {
        tenantId: context.tenantId,
        customerId,
        name: input.name?.trim(),
        mobile: input.mobile === undefined ? undefined : clean(input.mobile),
        locationText,
        latitude: touchesLocation ? (coordinates?.latitude ?? null) : undefined,
        longitude: touchesLocation ? (coordinates?.longitude ?? null) : undefined,
      });
      if (!updated) throw new NotFoundException('Customer not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'customer.updated',
        targetType: 'customer',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: {
          name: input.name !== undefined,
          mobile: input.mobile !== undefined,
          location: touchesLocation,
        },
      });
      return updated;
    });
  }

  /** Kept for the callers that only rename, so nothing has to send the other fields to do it. */
  async rename(context: RequestContext, customerId: string, name: string): Promise<CustomerSummary> {
    return this.update(context, customerId, { name });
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
