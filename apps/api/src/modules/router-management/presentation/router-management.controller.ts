import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';
import { AuthGuard, type AuthenticatedRequest } from '../../../auth/auth.guard';
import { RequestContextFactory } from '../../../auth/request-context.factory';
import type { RequestContext } from '../../../common/request-context';
import { RouterManagementService } from '../application/router-management.service';
import type {
  RouterCommand,
  RouterCommandAction,
  RouterManagedDevice,
  RouterSchedule,
} from '../infrastructure/router-management.repository';

class CreateCommandDto {
  @IsUUID()
  deviceId!: string;

  @IsIn(['info.get', 'reboot', 'wifi.set', 'wifi.get'])
  action!: RouterCommandAction;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown> | undefined;

  @IsOptional()
  @IsString()
  idempotencyKey?: string | undefined;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean | undefined;
}

class CreateScheduleDto {
  @IsUUID()
  deviceId!: string;

  @IsString()
  cron!: string;

  @IsOptional()
  @IsString()
  timezone?: string | undefined;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean | undefined;
}

/**
 * The router management API: the registry of router devices on a site, the
 * management commands queued against them (validated against the driver's
 * capabilities, and confirmed for the actions that change a device), and the
 * reboot schedules.
 */
@ApiTags('router-management')
@ApiBearerAuth()
@Controller({ path: 'router-management', version: '1' })
@UseGuards(AuthGuard)
export class RouterManagementController {
  constructor(
    private readonly service: RouterManagementService,
    private readonly contextFactory: RequestContextFactory,
  ) {}

  private context(request: AuthenticatedRequest): Promise<RequestContext> {
    return this.contextFactory.fromRequest(request);
  }

  @Get('devices')
  @ApiOperation({ summary: 'Router devices registered for a site' })
  @ApiOkResponse({ description: 'The devices, with their driver and capability flags' })
  async listDevices(
    @Req() request: AuthenticatedRequest,
    @Query('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: RouterManagedDevice[] }> {
    const context = await this.context(request);
    return { data: await this.service.listDevices(context, siteId) };
  }

  @Get('devices/:deviceId')
  @ApiOperation({ summary: 'One router device, with its driver and capability flags' })
  @ApiOkResponse({ description: 'The device' })
  async getDevice(
    @Req() request: AuthenticatedRequest,
    @Param('deviceId', new ParseUUIDPipe()) deviceId: string,
  ): Promise<{ data: RouterManagedDevice }> {
    const context = await this.context(request);
    return { data: await this.service.getDevice(context, deviceId) };
  }

  @Post('commands')
  @ApiOperation({
    summary: 'Queue a management command for a device. Reboot and wifi.set need confirm: true.',
  })
  @ApiOkResponse({ description: 'The command, queued' })
  async createCommand(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateCommandDto,
  ): Promise<{ data: RouterCommand }> {
    const context = await this.context(request);
    return { data: await this.service.createCommand(context, body) };
  }

  @Get('commands')
  @ApiOperation({ summary: 'Queued commands for a site, newest first' })
  @ApiOkResponse({ description: 'The commands' })
  async listCommands(
    @Req() request: AuthenticatedRequest,
    @Query('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: RouterCommand[] }> {
    const context = await this.context(request);
    return { data: await this.service.listCommands(context, siteId) };
  }

  @Get('commands/:commandId')
  @ApiOperation({ summary: 'One command' })
  @ApiOkResponse({ description: 'The command' })
  async getCommand(
    @Req() request: AuthenticatedRequest,
    @Param('commandId', new ParseUUIDPipe()) commandId: string,
  ): Promise<{ data: RouterCommand }> {
    const context = await this.context(request);
    return { data: await this.service.getCommand(context, commandId) };
  }

  @Get('schedules')
  @ApiOperation({ summary: 'Reboot schedules for a site' })
  @ApiOkResponse({ description: 'The schedules' })
  async listSchedules(
    @Req() request: AuthenticatedRequest,
    @Query('siteId', new ParseUUIDPipe()) siteId: string,
  ): Promise<{ data: RouterSchedule[] }> {
    const context = await this.context(request);
    return { data: await this.service.listSchedules(context, siteId) };
  }

  @Post('schedules')
  @ApiOperation({ summary: 'Create a reboot schedule for a device' })
  @ApiOkResponse({ description: 'The schedule' })
  async createSchedule(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateScheduleDto,
  ): Promise<{ data: RouterSchedule }> {
    const context = await this.context(request);
    return { data: await this.service.createSchedule(context, body) };
  }
}
