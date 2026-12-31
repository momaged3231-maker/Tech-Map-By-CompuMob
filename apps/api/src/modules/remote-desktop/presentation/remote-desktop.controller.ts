import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import type { RequestContext } from '../../../common/request-context';
import { RemoteDesktopService } from '../application/remote-desktop.service';
import type { RemoteSession } from '../infrastructure/remote-desktop.repository';

class StartSessionDto {
  /**
   * The machine to open. Optional because a person may open the remote screen itself, which is
   * how they reach a device the agent is not on: the connector machine relays to the rest of
   * the client's network from inside it.
   */
  @IsOptional()
  @IsUUID()
  assetId?: string | undefined;
}

class EndSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string | undefined;
}

/**
 * The remote desktop API: whether it is on, opening a session on one machine, reading the
 * session the page is showing, and closing it.
 *
 * Nothing here returns a credential or a MeshCentral token. The address the browser loads is
 * minted per request from the server's own configuration.
 */
@ApiTags('remote-desktop')
@ApiBearerAuth()
@Controller({ path: 'remote-desktop', version: '1' })
@UseGuards(AuthGuard)
export class RemoteDesktopController {
  constructor(
    private readonly service: RemoteDesktopService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get('config')
  @ApiOperation({ summary: 'Whether remote desktop is on, and whether this person may open a session' })
  @ApiOkResponse({ description: 'enabled, configured and mayOpen' })
  async config(@Req() request: AuthenticatedRequest): Promise<{
    data: { enabled: boolean; configured: boolean; mayOpen: boolean };
  }> {
    const context = await this.context(request);
    return { data: this.service.configFor(context) };
  }

  @Get('agent-invite')
  @ApiOperation({ summary: 'The link another machine installs the agent from. Owner or admin only.' })
  @ApiOkResponse({ description: 'A one-time invitation link for this company\'s device group' })
  async agentInvite(@Req() request: AuthenticatedRequest): Promise<{ data: { url: string; hours: number } }> {
    const context = await this.context(request);
    return { data: await this.service.agentInvite(context) };
  }

  @Post('sessions')
  @ApiOperation({ summary: 'Open a remote desktop session. Owner or admin only.' })
  @ApiOkResponse({ description: 'The session, with the address to show' })
  async start(
    @Req() request: AuthenticatedRequest,
    @Body() body: StartSessionDto,
  ): Promise<{ data: RemoteSession; embedUrl: string }> {
    const context = await this.context(request);
    const started = await this.service.start(context, body.assetId ?? null);
    return { data: started.session, embedUrl: started.embedUrl };
  }

  @Get('sessions/:sessionId')
  @ApiOperation({ summary: 'One session, for the page showing it' })
  @ApiOkResponse({ description: 'The session and its address' })
  async get(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ): Promise<{ data: RemoteSession; embedUrl: string }> {
    const context = await this.context(request);
    const found = await this.service.get(context, sessionId);
    return { data: found.session, embedUrl: found.embedUrl };
  }

  @Post('sessions/:sessionId/end')
  @ApiOperation({ summary: 'End a session. Recorded with the time it ran.' })
  @ApiOkResponse({ description: 'The closed session' })
  async end(
    @Req() request: AuthenticatedRequest,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Body() body: EndSessionDto,
  ): Promise<{ data: RemoteSession }> {
    const context = await this.context(request);
    return { data: await this.service.end(context, sessionId, body.reason ?? null) };
  }
}
