import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponse, ReadinessResponse } from '@techmap/contracts';
import { getRequestId, type RequestWithId } from '../../../../common/http/request-id';
import { GetHealthUseCase } from '../../application/use-cases/get-health.use-case';
import { GetReadinessUseCase } from '../../application/use-cases/get-readiness.use-case';

@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    private readonly getHealth: GetHealthUseCase,
    private readonly getReadiness: GetReadinessUseCase,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Readiness: registered dependency checks (internal contract)' })
  @ApiOkResponse({ description: 'Readiness payload; status is degraded when any check is down' })
  async readiness(@Req() req: RequestWithId): Promise<ReadinessResponse> {
    return { data: await this.getReadiness.execute(), meta: { requestId: getRequestId(req) } };
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness: the process is up and serving (internal contract)' })
  @ApiOkResponse({ description: 'Service is up' })
  async liveness(@Req() req: RequestWithId): Promise<HealthResponse> {
    return { data: await this.getHealth.execute(), meta: { requestId: getRequestId(req) } };
  }
}
