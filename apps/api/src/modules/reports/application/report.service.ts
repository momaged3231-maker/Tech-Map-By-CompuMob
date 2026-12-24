import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import { ReportRepository } from '../infrastructure/report.repository';
import { buildSiteReport } from '../report.builder';
import { renderSiteReportHtml } from '../report.html';
import { renderSiteReportPdf, siteReportPdfFilename } from '../report.pdf';
import type { SiteReportDocument } from '../report.types';

/**
 * The site documentation report, as a document and as HTML.
 *
 * Reading a site's report is a read of that site, so it uses the site permission the
 * rest of the API already enforces; there is no separate report permission to grant
 * or forget.
 */
@Injectable()
export class ReportService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: ReportRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async siteReport(context: RequestContext, siteId: string): Promise<SiteReportDocument> {
    assertCan(context.role, 'site', 'read');
    const generatedAt = new Date().toISOString();
    const source = await this.db.withTenantContext(claimsFor(context), (client) =>
      this.repository.loadSiteReport(client, context.tenantId, siteId, generatedAt),
    );
    if (!source) throw new NotFoundException('Site not found');
    return buildSiteReport(source);
  }

  async siteReportHtml(context: RequestContext, siteId: string): Promise<string> {
    return renderSiteReportHtml(await this.siteReport(context, siteId));
  }

  /**
   * The same document as a file. It is built from the same report, so the PDF and
   * the page can never describe the site differently; only the rendering differs.
   */
  async siteReportPdf(context: RequestContext, siteId: string): Promise<{ bytes: Buffer; filename: string }> {
    const report = await this.siteReport(context, siteId);
    return { bytes: renderSiteReportPdf(report), filename: siteReportPdfFilename(report) };
  }
}
