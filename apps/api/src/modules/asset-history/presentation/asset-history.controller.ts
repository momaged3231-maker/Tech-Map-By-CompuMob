import { Controller, Get, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { AssetHistoryService } from '../application/asset-history.service';

@ApiTags('assets')
@ApiBearerAuth()
@Controller({ path: 'assets', version: '1' })
@UseGuards(AuthGuard)
export class AssetHistoryController {
  constructor(
    private readonly history: AssetHistoryService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get(':assetId/history')
  @ApiOperation({ summary: 'What changed on this asset, when a scan saw it, and when it went quiet' })
  async read(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ) {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.history.history(context, assetId) };
  }
}
