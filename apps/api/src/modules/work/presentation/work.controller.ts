import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import { WorkService } from '../application/work.service';
import { CloseFaultDto, CreateVisitDto, OpenFaultDto } from './dto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@ApiTags('work')
@ApiBearerAuth()
@Controller({ path: 'visits', version: '1' })
@UseGuards(AuthGuard)
export class VisitsController {
  constructor(
    private readonly work: WorkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Visits, newest first, optionally for one site' })
  async list(@Req() request: AuthenticatedRequest, @Query('siteId') siteId?: string) {
    if (siteId !== undefined && !UUID.test(siteId)) throw new BadRequestException('siteId must be a site id');
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.work.listVisits(context, { siteId }) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Record a visit: who went, when, and what was done' })
  async create(@Req() request: AuthenticatedRequest, @Body() body: CreateVisitDto) {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.work.recordVisit(context, {
        siteId: body.siteId,
        projectId: body.projectId,
        performedOn: body.performedOn,
        summary: body.summary,
      }),
    };
  }
}

@ApiTags('work')
@ApiBearerAuth()
@Controller({ path: 'faults', version: '1' })
@UseGuards(AuthGuard)
export class FaultsController {
  constructor(
    private readonly work: WorkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Faults, open ones first' })
  async list(
    @Req() request: AuthenticatedRequest,
    @Query('siteId') siteId?: string,
    @Query('status') status?: string,
  ) {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.work.listFaults(context, {
        siteId,
        status: status === 'all' || status === 'closed' ? status : 'open',
      }),
    };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Open a fault by hand, against an asset or a site' })
  async open(@Req() request: AuthenticatedRequest, @Body() body: OpenFaultDto) {
    const context = await this.contextFactory.fromRequest(request);
    return {
      data: await this.work.openFault(context, {
        siteId: body.siteId,
        assetId: body.assetId,
        projectId: body.projectId,
        symptom: body.symptom,
      }),
    };
  }

  @Post(':faultId/close')
  @HttpCode(200)
  @ApiOperation({ summary: 'Close a fault with the visit that fixed it' })
  async close(
    @Req() request: AuthenticatedRequest,
    @Param('faultId', new ParseUUIDPipe()) faultId: string,
    @Body() body: CloseFaultDto,
  ) {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.work.closeFault(context, faultId, body.visitId) };
  }
}

@ApiTags('work')
@ApiBearerAuth()
@Controller({ path: 'alerts', version: '1' })
@UseGuards(AuthGuard)
export class AlertFaultController {
  constructor(
    private readonly work: WorkService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  @Post(':alertId/fault')
  @HttpCode(201)
  @ApiOperation({ summary: 'Turn an alert into a fault in one action' })
  async fromAlert(
    @Req() request: AuthenticatedRequest,
    @Param('alertId', new ParseUUIDPipe()) alertId: string,
  ) {
    const context = await this.contextFactory.fromRequest(request);
    return { data: await this.work.faultFromAlert(context, alertId) };
  }
}
