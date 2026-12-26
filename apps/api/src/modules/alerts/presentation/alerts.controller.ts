import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { AlertsService } from '../application/alerts.service';
import type { AlertView } from '../infrastructure/alert.repository';

const STATUSES = new Set(['open', 'resolved', 'all']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@ApiTags('alerts')
@ApiBearerAuth()
@Controller({ path: 'alerts', version: '1' })
@UseGuards(AuthGuard)
export class AlertsController {
  constructor(
    private readonly alerts: AlertsService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get()
  @ApiOperation({ summary: 'What changed on the network: devices that went down, came back, or were never documented' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query('siteId') siteId?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ): Promise<{ data: AlertView[] }> {
    if (siteId !== undefined && !UUID.test(siteId)) {
      throw new BadRequestException('siteId must be a site id');
    }
    if (status !== undefined && !STATUSES.has(status)) {
      throw new BadRequestException('status must be open, resolved or all');
    }
    const parsedLimit = limit === undefined ? undefined : Number(limit);
    if (parsedLimit !== undefined && (!Number.isInteger(parsedLimit) || parsedLimit < 1)) {
      throw new BadRequestException('limit must be a positive number');
    }

    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.alerts.list(context, {
        siteId,
        status: status as 'open' | 'resolved' | 'all' | undefined,
        limit: parsedLimit,
      }),
    };
  }
}
