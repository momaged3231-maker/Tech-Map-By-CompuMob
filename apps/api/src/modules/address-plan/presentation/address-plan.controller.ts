import { Controller, Get, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { AddressPlanService } from '../application/address-plan.service';

@ApiTags('networks')
@ApiBearerAuth()
@Controller({ path: 'network-segments', version: '1' })
@UseGuards(AuthGuard)
export class AddressPlanController {
  constructor(
    private readonly plans: AddressPlanService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get(':segmentId/address-plan')
  @ApiOperation({
    summary: 'Every address in the subnet, marked used, free, conflicting or reserved',
  })
  async plan(
    @Req() request: AuthenticatedRequest,
    @Param('segmentId', new ParseUUIDPipe()) segmentId: string,
  ) {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.plans.plan(context, segmentId) };
  }
}
