import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { ConnectorControlService } from '../application/connector-control.service';
import { ConnectorAuthGuard, type ConnectorRequest } from '../auth/connector-auth.guard';
import { CommandResultDto, PublishReleaseDto, QueueCommandDto, UploadReportDto } from './connector-control.dto';

const DEFAULT_LIMIT = 25;

/**
 * The agent's half of the control channel.
 *
 * Same door as the rest of the connector routes: a site token, and the tenant and the site
 * come from that token rather than from anything in the request. An agent can only ever be
 * handed an order addressed to its own credential.
 */
@ApiTags('connector')
@ApiBearerAuth()
@Controller({ path: 'connector', version: '1' })
@UseGuards(ConnectorAuthGuard)
export class ConnectorCommandController {
  constructor(private readonly control: ConnectorControlService) {}

  @Post('commands/next')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take the next order for this connector, signed; or say there is none' })
  async next(@Req() request: ConnectorRequest): Promise<{
    data: Awaited<ReturnType<ConnectorControlService['nextCommand']>>;
  }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return { data: await this.control.nextCommand(request.connector) };
  }

  @Post('commands/:commandId/result')
  @HttpCode(200)
  @ApiOperation({ summary: 'Report what happened to one order' })
  async result(
    @Req() request: ConnectorRequest,
    @Param('commandId', new ParseUUIDPipe()) commandId: string,
    @Body() body: CommandResultDto,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['recordResult']>> }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return {
      data: await this.control.recordResult(request.connector, commandId, {
        status: body.status,
        code: body.code ?? null,
        message: body.message ?? null,
      }),
    };
  }

  @Post('reports')
  @HttpCode(201)
  @ApiOperation({ summary: 'Upload a diagnostic bundle: versions, logs, the last scan, errors' })
  async report(
    @Req() request: ConnectorRequest,
    @Body() body: UploadReportDto,
  ): Promise<{ data: { id: string; byteSize: number } }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return {
      data: await this.control.uploadReport(request.connector, {
        commandId: body.commandId ?? null,
        agentVersion: body.agentVersion,
        summary: body.summary ?? {},
        payload: body.payload,
      }),
    };
  }
}

/**
 * The person's half: what was asked of this site's connector, and what came back.
 *
 * Reading is the same permission as reading the connector's report on the site panel; asking
 * for something is an owner's or an admin's decision, checked in the service.
 */
@ApiTags('connector')
@ApiBearerAuth()
@Controller({ path: 'sites', version: '1' })
@UseGuards(AuthGuard)
export class ConnectorCommandAdminController {
  constructor(
    private readonly control: ConnectorControlService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get(':siteId/connector-commands')
  @ApiOperation({ summary: 'The orders given to this site’s connector, newest first' })
  async listCommands(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Query('limit') limit?: string,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['listCommands']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.control.listCommands(context, siteId, ConnectorCommandAdminController.limit(limit)) };
  }

  @Post(':siteId/connector-commands')
  @HttpCode(201)
  @ApiOperation({ summary: 'Ask this site’s connector to scan, report, restart or update (owner or admin)' })
  async queue(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Body() body: QueueCommandDto,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['queueCommand']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.control.queueCommand(context, siteId, {
        kind: body.kind,
        version: body.version ?? null,
        deviceKey: body.deviceKey ?? null,
        mac: body.mac ?? null,
        name: body.name ?? null,
        ssid: body.ssid ?? null,
        wifiPassword: body.wifiPassword ?? null,
        wirelessInterface: body.wirelessInterface ?? null,
      }),
    };
  }

  @Get(':siteId/connector-reports')
  @ApiOperation({ summary: 'The diagnostic bundles this site’s connector has uploaded' })
  async listReports(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Query('limit') limit?: string,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['listReports']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.control.listReports(context, siteId, ConnectorCommandAdminController.limit(limit)) };
  }

  @Get(':siteId/connector-reports/:reportId')
  @ApiOperation({ summary: 'One diagnostic bundle, whole' })
  async readReport(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['readReport']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.control.readReport(context, siteId, reportId) };
  }

  private static limit(raw: string | undefined): number {
    if (raw === undefined) return DEFAULT_LIMIT;
    const value = Number(raw);
    return Number.isInteger(value) && value > 0 && value <= 200 ? value : DEFAULT_LIMIT;
  }
}

/**
 * The build list an update may name.
 *
 * Not tenant data: every customer runs the same product. Any signed-in person may read it, so
 * the panel can show what "update" would install; publishing is an owner's act, checked in the
 * service.
 */
@ApiTags('connector')
@ApiBearerAuth()
@Controller({ path: 'connector-releases', version: '1' })
@UseGuards(AuthGuard)
export class ConnectorReleaseController {
  constructor(
    private readonly control: ConnectorControlService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The connector builds that have been published' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query('limit') limit?: string,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['listReleases']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    const value = limit === undefined ? 20 : Number(limit);
    const parsed = Number.isInteger(value) && value > 0 && value <= 200 ? value : 20;
    return { data: await this.control.listReleases(context, parsed) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Publish a connector build: version, https link and its SHA-256 (owner or admin)' })
  async publish(
    @Req() request: AuthenticatedRequest,
    @Body() body: PublishReleaseDto,
  ): Promise<{ data: Awaited<ReturnType<ConnectorControlService['publishRelease']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.control.publishRelease(context, {
        version: body.version,
        downloadUrl: body.downloadUrl,
        sha256: body.sha256,
        notes: body.notes ?? null,
      }),
    };
  }
}
