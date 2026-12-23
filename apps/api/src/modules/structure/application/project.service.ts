import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Paged, PageQuery } from '../../../common/pagination';
import type { ProjectLinkResult, ProjectSummary, SiteSummary } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { isForeignKeyViolation } from '../../../common/pg-errors';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { ProjectRepository } from '../infrastructure/project.repository';

/**
 * Projects of a customer, and the sites they cover (D-20).
 * Same shape as the customer use cases: authorise, then one transaction that
 * holds the change and its audit event.
 */
@Injectable()
export class ProjectService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly repository: ProjectRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async list(
    context: RequestContext,
    options: { customerId?: string | undefined; includeArchived?: boolean | undefined; search?: string | null | undefined; page: PageQuery },
  ): Promise<Paged<ProjectSummary>> {
    assertCan(context.role, 'project', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listProjects(client, context.tenantId, options),
    );
  }

  async create(
    context: RequestContext,
    input: { customerId: string; name: string; description: string | null },
  ): Promise<ProjectSummary> {
    assertCan(context.role, 'project', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      let created: ProjectSummary;
      try {
        created = await this.repository.insertProject(client, {
          tenantId: context.tenantId,
          customerId: input.customerId,
          name: input.name,
          description: input.description,
          createdBy: context.userId,
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) throw new NotFoundException('Customer not found');
        throw error;
      }
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'project.created',
        targetType: 'project',
        targetId: created.id,
        requestId: context.requestId,
        metadata: { name: created.name, customerId: created.customerId },
      });
      return created;
    });
  }

  async update(
    context: RequestContext,
    projectId: string,
    changes: { name?: string; description?: string | null },
  ): Promise<ProjectSummary> {
    assertCan(context.role, 'project', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const current = await this.repository.findProject(client, context.tenantId, projectId);
      if (!current) throw new NotFoundException('Project not found');
      const updated = await this.repository.updateProject(client, {
        tenantId: context.tenantId,
        projectId,
        name: changes.name ?? current.name,
        description: changes.description === undefined ? current.description : changes.description,
      });
      if (!updated) throw new NotFoundException('Project not found');
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'project.updated',
        targetType: 'project',
        targetId: updated.id,
        requestId: context.requestId,
        metadata: { name: updated.name },
      });
      return updated;
    });
  }

  async listSites(context: RequestContext, projectId: string): Promise<SiteSummary[]> {
    assertCan(context.role, 'project', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listProjectSites(client, context.tenantId, projectId),
    );
  }

  /**
   * Links a site to a project. Both must belong to the same customer, which the
   * join in the repository enforces; a site of another customer is reported as
   * not found rather than confirming that the id exists somewhere else.
   */
  async linkSite(context: RequestContext, projectId: string, siteId: string): Promise<ProjectLinkResult> {
    assertCan(context.role, 'project', 'update');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const project = await this.repository.findProject(client, context.tenantId, projectId);
      if (!project) throw new NotFoundException('Project not found');

      const linked = await this.repository.linkSite(client, {
        tenantId: context.tenantId,
        projectId,
        siteId,
        linkedBy: context.userId,
      });

      if (linked) {
        await this.audit.record(client, {
          tenantId: context.tenantId,
          actorUserId: context.userId,
          action: 'project.site_linked',
          targetType: 'project',
          targetId: projectId,
          requestId: context.requestId,
          metadata: { siteId },
        });
        return { projectId, siteId, linked: true };
      }

      // No row inserted: either the link already exists, or the site is not this
      // customer's. Only the first is a success without a new audit event.
      const sites = await this.repository.listProjectSites(client, context.tenantId, projectId);
      if (sites.some((site) => site.id === siteId)) {
        return { projectId, siteId, linked: false };
      }
      throw new NotFoundException('Site not found for this customer');
    });
  }
}
