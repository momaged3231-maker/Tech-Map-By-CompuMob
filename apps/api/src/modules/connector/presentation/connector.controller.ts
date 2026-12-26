import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import type { RequestWithId } from '../../../common/http/request-id';
import { ConnectorService } from '../application/connector.service';
import { ConnectorAuthGuard, type ConnectorRequest } from '../auth/connector-auth.guard';
import {
  EnrollDto,
  HandshakeDto,
  HeartbeatDto,
  ObservationsDto,
  StartRunDto,
  UpdateConnectorSettingsDto,
  UpdateSiteDiscoveryDto,
} from './dto';

/**
 * Enrollment: the one connector route that has no credential yet, because the code is
 * the credential. Everything it can do is bounded by that code: it names a site, and the
 * token it mints is scoped to it.
 */
@ApiTags('connector')
@Controller({ path: 'connector', version: '1' })
export class ConnectorEnrollController {
  constructor(private readonly connector: ConnectorService) {}

  @Post('enroll')
  @HttpCode(201)
  @ApiOperation({ summary: 'Exchange a single-use enrollment code for a site token' })
  async enroll(@Body() body: EnrollDto, @Req() request: RequestWithId): Promise<{
    data: { siteId: string; siteName: string; token: string; tokenExpiresAt: string };
  }> {
    const ip = typeof request.ip === 'string' ? request.ip : null;
    return {
      data: await this.connector.enroll(
        {
          code: body.code,
          machineName: body.machineName,
          agentVersion: body.agentVersion,
          osVersion: body.osVersion,
        },
        ip,
      ),
    };
  }
}

/**
 * The reporting side. A site token authenticates here and nowhere else, and the tenant
 * and site come from the token, never from the body.
 */
@ApiTags('connector')
@ApiBearerAuth()
@Controller({ path: 'connector', version: '1' })
@UseGuards(ConnectorAuthGuard)
export class ConnectorController {
  constructor(private readonly connector: ConnectorService) {}

  @Post('handshake')
  @HttpCode(200)
  @ApiOperation({ summary: 'Where this agent is, when its token expires, and whether it may scan' })
  async handshake(
    @Req() request: ConnectorRequest,
    // The body is what the DTO pipe validates (agentVersion, spoolDepth, lastRunAt); the
    // service does not read it yet, and dropping the parameter would drop the validation.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    @Body() body: HandshakeDto,
  ): Promise<{ data: Awaited<ReturnType<ConnectorService['handshake']>> }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return {
      data: await this.connector.handshake(request.connector),
    };
  }

  @Post('heartbeat')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record what the agent is doing, and answer whether to do more' })
  async heartbeat(
    @Req() request: ConnectorRequest,
    @Body() body: HeartbeatDto,
  ): Promise<{ data: { scanRequested: boolean; rotateNow: boolean } }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return {
      data: await this.connector.heartbeat(request.connector, {
        state: body.state,
        spoolDepth: body.spoolDepth,
        oldestSpooledAt: body.oldestSpooledAt ?? null,
        lastRunAt: body.lastRunAt ?? null,
        lastErrorCode: body.lastErrorCode ?? null,
        lastErrorMessage: body.lastErrorMessage ?? null,
        lastRunKey: body.lastRunKey ?? null,
        devicesIdentified: body.devicesIdentified ?? null,
        agentVersion: body.agentVersion,
      }),
    };
  }

  @Post('runs')
  @HttpCode(201)
  @ApiOperation({ summary: 'Report a discovery run; a repeated run id settles on the first' })
  @ApiOkResponse({ description: 'The run id, and whether this was a repeat' })
  async startRun(
    @Req() request: ConnectorRequest,
    @Body() body: StartRunDto,
  ): Promise<{ data: { runId: string; duplicate: boolean } }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return {
      data: await this.connector.startRun(request.connector, {
        runId: body.runId,
        startedAt: body.startedAt,
        finishedAt: body.finishedAt ?? null,
        agentVersion: body.agentVersion,
        subnets: body.subnets ?? [],
        stats: body.stats ?? {},
        gaps: body.gaps ?? [],
      }),
    };
  }

  @Post('runs/:runKey/observations')
  @HttpCode(200)
  @ApiOperation({ summary: 'Append a batch of observations to a run; a repeated batch is a no-op' })
  async observations(
    @Req() request: ConnectorRequest,
    @Param('runKey') runKey: string,
    @Body() body: ObservationsDto,
  ): Promise<{
    data: { accepted: number; rejected: number; rejectedKeys: string[]; candidateIds: string[] };
  }> {
    if (!request.connector) throw new Error('Connector guard did not run');
    return {
      data: await this.connector.recordObservations(request.connector, runKey, {
        batchId: body.batchId ?? '',
        observations: body.observations,
      }),
    };
  }
}

/**
 * The admin side, and deliberately a user route: issuing a code places an agent on a
 * site, so it is a person's decision made with a session, not something a connector
 * token can do.
 */
@ApiTags('connector')
@ApiBearerAuth()
@Controller({ path: 'sites', version: '1' })
@UseGuards(AuthGuard)
export class ConnectorAdminController {
  constructor(
    private readonly connector: ConnectorService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get(':siteId/discovery')
  @ApiOperation({ summary: 'Whether this site may be scanned, and since when' })
  async readDiscovery(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: { allowed: boolean; allowedAt: string | null; subnets: string[] } }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.connector.siteDiscovery(context, siteId) };
  }

  @Get(':siteId/connector-state')
  @ApiOperation({ summary: 'What the connector last reported for this site, and whether it is well' })
  async connectorState(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: Awaited<ReturnType<ConnectorService['connectorState']>> }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.connector.connectorState(context, siteId) };
  }

  @Patch(':siteId/discovery')
  @ApiOperation({ summary: 'Allow or stop scanning this site (owner or admin)' })
  async writeDiscovery(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
    @Body() body: UpdateSiteDiscoveryDto,
  ): Promise<{ data: { allowed: boolean; allowedAt: string | null; subnets: string[] } }> {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.connector.setSiteDiscovery(context, siteId, {
        allowed: body.allowed,
        subnets: body.subnets,
      }),
    };
  }

  @Post(':siteId/connector-codes')
  @HttpCode(201)
  @ApiOperation({ summary: 'Issue a single-use enrollment code for a site (owner or admin)' })
  async issueCode(
    @Req() request: AuthenticatedRequest,
    @Param('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: { code: string; expiresAt: string; siteId: string } }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.connector.issueEnrollmentCode(context, siteId) };
  }
}

/**
 * The tenant's discovery settings, which are the owner's decision rather than a site's:
 * SNMP v2c is allowed but off, and an admin turns it on for one tenant at a time (D7).
 */
@ApiTags('connector')
@ApiBearerAuth()
@Controller({ path: 'tenant', version: '1' })
@UseGuards(AuthGuard)
export class ConnectorSettingsController {
  constructor(
    private readonly connector: ConnectorService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get('connector-settings')
  @ApiOperation({ summary: 'Whether SNMP v2c discovery is allowed for this tenant' })
  async read(@Req() request: AuthenticatedRequest): Promise<{ data: { snmpV2cAllowed: boolean } }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.connector.connectorSettings(context) };
  }

  @Patch('connector-settings')
  @ApiOperation({ summary: 'Allow or stop SNMP v2c discovery for this tenant (owner or admin)' })
  async update(
    @Req() request: AuthenticatedRequest,
    @Body() body: UpdateConnectorSettingsDto,
  ): Promise<{ data: { snmpV2cAllowed: boolean } }> {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.connector.updateConnectorSettings(context, body) };
  }
}
