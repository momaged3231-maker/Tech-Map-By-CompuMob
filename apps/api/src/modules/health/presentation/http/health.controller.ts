import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { HealthResponse } from '@techmap/contracts';
import { GetHealthUseCase } from '../../application/use-cases/get-health.use-case';

@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly getHealth: GetHealthUseCase) {}

  @Get()
  @ApiOperation({ summary: 'API liveness probe (internal contract)' })
  @ApiOkResponse({ description: 'Service is up' })
  async getHealthStatus(@Req() req: Request): Promise<HealthResponse> {
    const data = await this.getHealth.execute();
    const headerId = req.headers['x-request-id'];
    return {
      data,
      meta: { requestId: typeof headerId === 'string' && headerId ? headerId : randomUUID() },
    };
  }
}
