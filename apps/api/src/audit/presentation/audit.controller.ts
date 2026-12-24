import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuditEventSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../auth/auth.guard';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { parsePageQuery, searchTerm, type Paged, type RawPageQuery } from '../../common/pagination';
import { ListAuditQueryDto } from '../../common/list-queries.dto';
import { type RequestContext } from '../../common/request-context';
import { AuditReadService } from '../audit-read.service';
import { AUDIT_SORTS } from '../audit-query.repository';

@ApiTags('audit')
@ApiBearerAuth()
@Controller({ path: 'audit', version: '1' })
@UseGuards(AuthGuard)
export class AuditController {
  constructor(
    private readonly audit: AuditReadService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'The tenant audit trail: who changed what, newest first' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListAuditQueryDto,
  ): Promise<Paged<AuditEventSummary>> {
    return this.audit.list(await this.context(request), {
      search: searchTerm(query.q),
      page: parsePageQuery(query, AUDIT_SORTS),
    });
  }
}
