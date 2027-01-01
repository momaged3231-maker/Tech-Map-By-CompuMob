import { Inject, Injectable, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { AssetStatus } from '@techmap/contracts';
import { AUDIT_PORT, type AuditPort } from '../../../audit/audit.port';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { AssetRepository } from '../infrastructure/asset.repository';
import { planAssetImport, type ImportProblem } from '../csv/asset-csv';

export interface AssetImportPreviewRow {
  line: number;
  name: string;
  status: AssetStatus;
  serialNumber: string | null;
  notes: string | null;
  siteId: string | null;
  siteName: string | null;
  /** The site the row will land on, once a name has been matched to one. */
  resolvedSiteId: string | null;
}

export interface AssetImportPreview {
  rows: AssetImportPreviewRow[];
  problems: ImportProblem[];
  ignoredColumns: string[];
  totals: { rows: number; ready: number; blocked: number };
}

export interface AssetImportResult {
  created: number;
  /** The sites the new assets landed on, so the screen can show where they went. */
  siteIds: string[];
}

/**
 * Importing assets from a spreadsheet.
 *
 * Two steps, one rule set: a preview that writes nothing and says exactly which rows
 * would fail, then an import that refuses the whole file if anything is still wrong.
 * Importing the valid half of a file is how a person ends up with assets they cannot
 * account for, so the file is all or nothing and the preview is the place to fix it.
 */
@Injectable()
export class AssetImportService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    @Inject(AUDIT_PORT) private readonly audit: AuditPort,
    private readonly assets: AssetRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async preview(context: RequestContext, csv: string): Promise<AssetImportPreview> {
    assertCan(context.role, 'asset', 'create');
    const plan = planAssetImport(csv);

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const problems = [...plan.problems];
      const names = [...new Set(plan.rows.map((row) => row.siteName).filter((name): name is string => Boolean(name)))];
      const sitesByName = await this.assets.findSitesByNames(client, context.tenantId, names);

      const rows = plan.rows.map((row) => {
        const resolvedSiteId = row.siteId ?? sitesByName.get(row.siteName?.trim().toLowerCase() ?? '') ?? null;
        if (!row.siteId && row.siteName && !resolvedSiteId) {
          problems.push({
            line: row.line,
            field: 'siteName',
            message: `No site called "${row.siteName}" here. Check the name, or use the site's id.`,
          });
        }
        return {
          line: row.line,
          name: row.name,
          status: row.status,
          serialNumber: row.serialNumber,
          notes: row.notes,
          siteId: row.siteId,
          siteName: row.siteName,
          resolvedSiteId,
        };
      });

      const blocked = new Set(problems.filter((problem) => problem.line > 0).map((problem) => problem.line));
      return {
        rows,
        problems,
        ignoredColumns: plan.ignoredColumns,
        totals: { rows: rows.length, ready: rows.length - blocked.size, blocked: blocked.size },
      };
    });
  }

  async import(context: RequestContext, csv: string): Promise<AssetImportResult> {
    assertCan(context.role, 'asset', 'create');

    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const plan = planAssetImport(csv);
      const problems: ImportProblem[] = [...plan.problems];
      const names = [...new Set(plan.rows.map((row) => row.siteName).filter((name): name is string => Boolean(name)))];
      const sitesByName = await this.assets.findSitesByNames(client, context.tenantId, names);

      const resolved = plan.rows.map((row) => {
        const siteId = row.siteId ?? sitesByName.get(row.siteName?.trim().toLowerCase() ?? '') ?? null;
        if (!siteId) {
          problems.push({
            line: row.line,
            field: 'siteName',
            message: `No site called "${row.siteName ?? ''}" here.`,
          });
        }
        return { row, siteId };
      });

      if (problems.length > 0) {
        // Nothing is written: the caller gets the same list the preview would give.
        throw new UnprocessableEntityException({
          message: 'Nothing was imported. The file still has rows that cannot be used.',
          code: 'ASSET_IMPORT_INVALID',
          problems,
        });
      }

      const siteIds = new Set<string>();
      for (const { row, siteId } of resolved) {
        if (!siteId) continue;
        await this.assets.insertAsset(client, {
          tenantId: context.tenantId,
          siteId,
          name: row.name,
          status: row.status,
          manufacturerId: null,
          modelId: null,
          modelText: null,
          // An import says where the device is by site; the room is filled in later, by hand.
          locationId: null,
          serialNumber: row.serialNumber,
          notes: row.notes,
          category: 'other',
          specs: {},
          createdBy: context.userId,
        });
        siteIds.add(siteId);
      }

      // One audit event for the import, not one per row: the event records who brought
      // the file in, how many assets it held and where they landed, and each asset row
      // keeps its own created_at and created_by.
      await this.audit.record(client, {
        tenantId: context.tenantId,
        actorUserId: context.userId,
        action: 'asset.imported',
        targetType: 'asset',
        targetId: null,
        requestId: context.requestId,
        metadata: { created: resolved.length, siteIds: [...siteIds] },
      });

      return { created: resolved.length, siteIds: [...siteIds] };
    });
  }
}
