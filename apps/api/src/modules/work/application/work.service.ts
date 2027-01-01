import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { WorkRepository, type FaultRow, type VisitRow } from '../infrastructure/work.repository';
import { FAULTABLE_ALERT_KINDS, refuseClose, symptomFromAlert } from './work-rules';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The work: recording a visit, opening a fault, and closing one with the visit that fixed it.
 *
 * The two writes that matter are both one action, because that is how the job happens:
 * somebody sees an alert and turns it into a fault, and somebody comes back from site and
 * closes the fault with the visit they just recorded.
 */
@Injectable()
export class WorkService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: WorkRepository,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async recordVisit(
    context: RequestContext,
    input: {
      siteId: string;
      projectId?: string | undefined;
      performedOn?: string | undefined;
      summary: string;
    },
  ): Promise<VisitRow> {
    assertCan(context.role, 'asset', 'update');
    const summary = input.summary.trim();
    if (summary === '') throw new BadRequestException('A visit needs a summary of what was done');

    const performedOn = input.performedOn ?? new Date().toISOString().slice(0, 10);
    if (!DATE.test(performedOn)) throw new BadRequestException('performedOn must be a date, as YYYY-MM-DD');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      if (!(await this.repository.siteExists(client, context.tenantId, input.siteId))) {
        throw new NotFoundException('Site not found');
      }

      // A project belongs to a customer and reaches a site through its link, so the only
      // projects a visit may name are the ones already linked to this site.
      if (input.projectId && !(await this.repository.projectLinkedToSite(client, context.tenantId, input.projectId, input.siteId))) {
        throw new BadRequestException('That project is not linked to this site');
      }

      const visit = await this.repository.insertVisit(client, {
        tenantId: context.tenantId,
        siteId: input.siteId,
        projectId: input.projectId ?? null,
        technicianUserId: context.userId,
        performedOn,
        summary,
        createdBy: context.userId,
      });

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'visit.recorded',
        targetType: 'visit',
        targetId: visit.id,
        requestId: context.requestId,
        metadata: { siteId: visit.siteId, projectId: visit.projectId, performedOn: visit.performedOn },
      });

      return visit;
    });
  }

  async listVisits(context: RequestContext, options: { siteId?: string | undefined; limit?: number | undefined }): Promise<VisitRow[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listVisits(client, context.tenantId, {
        siteId: options.siteId ?? null,
        limit: Math.min(Math.max(options.limit ?? 100, 1), 200),
      }),
    );
  }

  async openFault(
    context: RequestContext,
    input: {
      siteId?: string | undefined;
      assetId?: string | undefined;
      projectId?: string | undefined;
      symptom: string;
    },
  ): Promise<FaultRow> {
    assertCan(context.role, 'asset', 'update');
    const symptom = input.symptom.trim();
    if (symptom === '') throw new BadRequestException('A fault needs a symptom');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      // The asset decides the site when both are given: a fault about a device belongs to
      // the site the device is on, and letting the two disagree would put the work on the
      // wrong visit list.
      let siteId = input.siteId ?? null;
      if (input.assetId) {
        const assetSite = await this.repository.assetSite(client, context.tenantId, input.assetId);
        if (!assetSite) throw new NotFoundException('Asset not found');
        siteId = assetSite;
      }
      if (!siteId) throw new BadRequestException('A fault needs an asset or a site');
      if (!(await this.repository.siteExists(client, context.tenantId, siteId))) {
        throw new NotFoundException('Site not found');
      }

      // Same rule as a visit: the project has to be one this site is already linked to.
      if (input.projectId && !(await this.repository.projectLinkedToSite(client, context.tenantId, input.projectId, siteId))) {
        throw new BadRequestException('That project is not linked to this site');
      }

      const fault = await this.repository.insertFault(client, {
        tenantId: context.tenantId,
        siteId,
        projectId: input.projectId ?? null,
        assetId: input.assetId ?? null,
        symptom,
        openedAt: new Date().toISOString(),
        openedBy: context.userId,
        alertId: null,
      });

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'fault.opened',
        targetType: 'fault',
        targetId: fault.id,
        requestId: context.requestId,
        metadata: { siteId: fault.siteId, projectId: fault.projectId, assetId: fault.assetId, symptom },
      });

      return fault;
    });
  }

  /**
   * One press: the alert becomes a fault.
   *
   * The fault carries the alert's device, site and time, and its symptom quotes the numbers
   * that made the alert fire. Pressing it twice is not a second fault - the second press is
   * answered with the first one, because an outage is one piece of work.
   */
  async faultFromAlert(context: RequestContext, alertId: string): Promise<FaultRow> {
    assertCan(context.role, 'asset', 'update');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const alert = await this.repository.alertForFault(client, context.tenantId, alertId);
      if (!alert) throw new NotFoundException('Alert not found');
      if (!FAULTABLE_ALERT_KINDS.has(alert.kind)) {
        throw new BadRequestException('That alert is not something to work on');
      }

      const existing = await this.repository.faultForAlert(client, context.tenantId, alertId);
      if (existing) {
        throw new ConflictException({
          code: 'FAULT_EXISTS',
          message: 'That alert is already a fault.',
          faultId: existing.id,
        });
      }

      const fault = await this.repository.insertFault(client, {
        tenantId: context.tenantId,
        siteId: alert.siteId,
        // An alert knows its device and its site, not its project: the work can be filed
        // under one later, when somebody says which job it belongs to.
        projectId: null,
        assetId: alert.assetId,
        symptom: symptomFromAlert(alert, {
          assetTag: alert.assetTag,
          assetName: alert.assetName,
          siteName: alert.siteName,
        }),
        openedAt: alert.detectedAt,
        openedBy: context.userId,
        alertId: alert.id,
      });

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'fault.opened',
        targetType: 'fault',
        targetId: fault.id,
        requestId: context.requestId,
        metadata: { siteId: fault.siteId, assetId: fault.assetId, alertId: alert.id },
      });

      return fault;
    });
  }

  async listFaults(
    context: RequestContext,
    options: { siteId?: string | undefined; status?: 'open' | 'closed' | 'all' | undefined; limit?: number | undefined },
  ): Promise<FaultRow[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.listFaults(client, context.tenantId, {
        siteId: options.siteId ?? null,
        status: options.status ?? 'open',
        limit: Math.min(Math.max(options.limit ?? 100, 1), 200),
      }),
    );
  }

  /** A fault is closed by a visit, and by nothing else. */
  async closeFault(context: RequestContext, faultId: string, visitId: string): Promise<FaultRow> {
    assertCan(context.role, 'asset', 'update');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const fault = await this.repository.findFault(client, context.tenantId, faultId);
      if (!fault) throw new NotFoundException('Fault not found');
      const visit = await this.repository.findVisit(client, context.tenantId, visitId);
      if (!visit) throw new NotFoundException('Visit not found');

      const refusal = refuseClose(
        { id: fault.id, siteId: fault.siteId, closedAt: fault.closedAt },
        { id: visit.id, siteId: visit.siteId, performedOn: visit.performedOn },
      );
      if (refusal === 'FAULT_ALREADY_CLOSED') {
        throw new ConflictException({ code: 'FAULT_ALREADY_CLOSED', message: 'That fault is already closed.' });
      }
      if (refusal === 'VISIT_OTHER_SITE') {
        throw new ConflictException({
          code: 'VISIT_OTHER_SITE',
          message: `That visit was to ${visit.siteName}, and the fault is at ${fault.siteName}.`,
        });
      }

      // The closing time is the visit's own date, not now: a visit recorded a week after the
      // fact should not make the outage look a week longer than it was.
      const closedAt = new Date(`${visit.performedOn}T12:00:00.000Z`).toISOString();
      const closed = await this.repository.closeFault(client, {
        tenantId: context.tenantId,
        faultId,
        visitId,
        closedAt: closedAt < fault.openedAt ? fault.openedAt : closedAt,
      });
      if (!closed) throw new NotFoundException('Fault not found');

      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'fault.closed',
        targetType: 'fault',
        targetId: faultId,
        requestId: context.requestId,
        metadata: { visitId, siteId: fault.siteId },
      });

      return closed;
    });
  }
}
