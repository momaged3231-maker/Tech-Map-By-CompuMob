import { Controller, Get, Header, Param, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { ReportService } from '../application/report.service';
import type { SiteReportDocument } from '../report.types';

/**
 * Two views of one document: JSON for a screen that wants to render it its own way,
 * HTML for printing or saving as PDF. Both come from the same builder, so they cannot
 * disagree about what the site contains.
 */
@ApiTags('reports')
@ApiBearerAuth()
@Controller({ path: 'sites', version: '1' })
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(
    private readonly reports: ReportService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get(':siteId/report')
  @ApiOperation({ summary: 'The site documentation report as data' })
  async report(
    @Req() request: AuthenticatedRequest,
    @Param('siteId') siteId: string,
  ): Promise<{ data: SiteReportDocument }> {
    return { data: await this.reports.siteReport(await this.context(request), siteId) };
  }

  @Get(':siteId/report.html')
  @ApiOperation({ summary: 'The site documentation report as a printable page' })
  @ApiProduces('text/html')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Disposition', 'inline; filename="site-report.html"')
  async reportHtml(@Req() request: AuthenticatedRequest, @Param('siteId') siteId: string): Promise<string> {
    return this.reports.siteReportHtml(await this.context(request), siteId);
  }
}
