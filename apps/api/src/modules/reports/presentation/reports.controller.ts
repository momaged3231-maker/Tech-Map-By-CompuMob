import { Controller, Get, Header, Param, ParseUUIDPipe, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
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
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: SiteReportDocument }> {
    return { data: await this.reports.siteReport(await this.context(request), siteId) };
  }

  @Get(':siteId/report.pdf')
  @ApiOperation({ summary: 'The site documentation report as a PDF file' })
  @ApiProduces('application/pdf')
  async reportPdf(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Res() response: Response,
  ): Promise<void> {
    const report = await this.reports.siteReportPdf(await this.context(request), siteId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
    response.setHeader('Content-Length', String(report.bytes.length));
    // The bytes are written straight to the socket: the framework would otherwise
    // serialise a Buffer as JSON and hand the client an array of numbers.
    response.end(report.bytes);
  }

  @Get(':siteId/report.html')
  @ApiOperation({ summary: 'The site documentation report as a printable page' })
  @ApiProduces('text/html')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Disposition', 'inline; filename="site-report.html"')
  async reportHtml(@Req() request: AuthenticatedRequest, @Param('siteId', new ParseUUIDPipe()) siteId: string): Promise<string> {
    return this.reports.siteReportHtml(await this.context(request), siteId);
  }
}
