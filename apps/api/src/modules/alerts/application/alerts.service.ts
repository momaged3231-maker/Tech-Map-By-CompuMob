import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import {
  ABSENT_RUNS_FOR_DOWN,
  PRESENT_RUNS_BEFORE_ABSENCE,
  evaluateAlerts,
} from '../alert-rules';
import { AlertRepository, type AlertView } from '../infrastructure/alert.repository';

/**
 * How much scan history the rules need: the absence streak, the scans that prove the device
 * was there before it, and one more so the site rule has a previous scan to compare with.
 */
export const HISTORY_RUNS = ABSENT_RUNS_FOR_DOWN + PRESENT_RUNS_BEFORE_ABSENCE + 2;

export interface EvaluationResult {
  opened: number;
  resolved: number;
}

/**
 * Alerts are decided when a scan arrives, and nowhere else.
 *
 * That is the honest design for a product whose data arrives in batches: there is no clock
 * to poll and no state to keep, so "the connector has not reported for a day" cannot be
 * mistaken for "forty devices went down". The cost is latency, and the cost is stated on the
 * screen rather than hidden: a device shows up as down on the scan after the third one it
 * missed.
 */
@Injectable()
export class AlertsService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: AlertRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  /**
   * Recompute the site's alerts from the runs it has, and write only the difference.
   *
   * Called inside the ingest transaction, with the ingest's own client, so a scan and the
   * alerts it implies land together. Idempotent: running it twice over the same history
   * writes nothing the second time, which is what makes a retried batch safe.
   */
  async evaluateAfterScan(
    client: PoolClient,
    input: { tenantId: string; siteId: string; runId: string },
  ): Promise<EvaluationResult> {
    const newest = await this.repository.newestRun(client, input.tenantId, input.siteId);
    // A late batch for an older run must not be read as "this is the current state of the
    // site": the newest scan decides, and only it does.
    if (!newest || newest.id !== input.runId) return { opened: 0, resolved: 0 };

    const runs = await this.repository.recentRuns(client, input.tenantId, input.siteId, HISTORY_RUNS);
    const [watched, observed, openAlerts, newDevices] = await Promise.all([
      this.repository.watchedDevices(client, input.tenantId, input.siteId),
      this.repository.observedDevices(
        client,
        input.tenantId,
        input.siteId,
        runs.map((run) => run.id),
      ),
      this.repository.openAlerts(client, input.tenantId, input.siteId),
      this.repository.newDevices(client, input.tenantId, input.siteId, newest.id),
    ]);

    const openCandidateIds = openAlerts
      .filter((alert) => alert.kind === 'undocumented_device' && alert.candidateId !== null)
      .map((alert) => alert.candidateId as string);
    const reviewedCandidateIds = await this.repository.reviewedCandidates(
      client,
      input.tenantId,
      openCandidateIds,
    );

    const evaluation = evaluateAlerts({
      runs,
      watched,
      observed,
      openAlerts,
      newDevices,
      reviewedCandidateIds,
    });

    let opened = 0;
    for (const alert of evaluation.open) {
      const id = await this.repository.insert(client, {
        tenantId: input.tenantId,
        siteId: input.siteId,
        kind: alert.kind,
        assetId: alert.assetId,
        candidateId: alert.candidateId,
        runId: alert.runId,
        detectedAt: alert.detectedAt,
        detail: alert.detail,
      });
      if (id) opened += 1;
    }

    let resolved = 0;
    for (const resolution of evaluation.resolve) {
      const done = await this.repository.resolve(
        client,
        input.tenantId,
        resolution.alertId,
        resolution.at,
        resolution.detail,
      );
      if (done) resolved += 1;
    }

    return { opened, resolved };
  }

  /**
   * The list a person reads. Reading alerts is asset:read, the same permission that lets
   * someone look at the devices the alerts are about.
   */
  async list(
    context: RequestContext,
    filters: { siteId?: string | undefined; status?: 'open' | 'resolved' | 'all' | undefined; limit?: number | undefined },
  ): Promise<AlertView[]> {
    assertCan(context.role, 'asset', 'read');
    return this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.list(client, context.tenantId, {
        siteId: filters.siteId ?? null,
        status: filters.status ?? 'open',
        limit: Math.min(Math.max(filters.limit ?? 100, 1), 200),
      }),
    );
  }
}
