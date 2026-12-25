import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { NvrChannelSummary } from '@techmap/contracts';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { type RequestContext } from '../../../common/request-context';
import { NvrChannelService } from '../application/nvr-channel.service';
import { AssignChannelDto } from './dto';

@ApiTags('assets')
@ApiBearerAuth()
@Controller({ path: 'assets/:assetId/channels', version: '1' })
@UseGuards(AuthGuard)
export class NvrChannelsController {
  constructor(
    private readonly channels: NvrChannelService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get()
  @ApiOperation({ summary: 'The channel map of an NVR, one row per channel' })
  @ApiOkResponse({ description: 'Channels in order, each with the camera on it or null' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<{ data: NvrChannelSummary[] }> {
    const context = await this.context(request);
    return { data: await this.channels.list(context, assetId) };
  }

  @Put(':channelNumber')
  @ApiOperation({ summary: 'Put a camera on a channel, or clear the channel with null' })
  async assign(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Param('channelNumber', new ParseIntPipe()) channelNumber: number,
    @Body() body: AssignChannelDto,
  ): Promise<{ data: NvrChannelSummary }> {
    const context = await this.context(request);
    return { data: await this.channels.assign(context, assetId, channelNumber, body.cameraAssetId ?? null) };
  }
}

/** The camera's side of the map: which recorder it is on, and on which channel. */
@ApiTags('assets')
@ApiBearerAuth()
@Controller({ path: 'assets/:assetId/recorder', version: '1' })
@UseGuards(AuthGuard)
export class AssetRecorderController {
  constructor(
    private readonly channels: NvrChannelService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The NVR and channel a camera sits on, or null' })
  async find(
    @Req() request: AuthenticatedRequest,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<{ data: { nvrAssetId: string; nvrName: string; channelNumber: number } | null }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.channels.recorderOf(context, assetId) };
  }
}
