import { ConflictException, BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { assertCan } from '../../../auth/permissions';
import { claimsFor, type RequestContext } from '../../../common/request-context';
import { UnitOfWork } from '../../../database/unit-of-work';
import {
  RouterManagementRepository,
  type RouterCommand,
  type RouterCommandAction,
  type RouterManagedDevice,
  type RouterSchedule,
} from '../infrastructure/router-management.repository';

/** The capability key each action needs, in the stored device row. */
const ACTION_CAPABILITY: Record<RouterCommandAction, string> = {
  'info.get': 'info_read',
  reboot: 'reboot',
  'wifi.set': 'wifi_write',
  'wifi.get': 'wifi_read',
};

/** The actions a requester must confirm explicitly, because they change a device. */
const CONFIRM_REQUIRED: RouterCommandAction[] = ['reboot', 'wifi.set'];

export interface CreateCommandInput {
  deviceId: string;
  action: RouterCommandAction;
  payload?: Record<string, unknown> | undefined;
  idempotencyKey?: string | undefined;
  confirm?: boolean | undefined;
}

export interface CreateScheduleInput {
  deviceId: string;
  cron: string;
  timezone?: string | undefined;
  enabled?: boolean | undefined;
}

/**
 * The router management use cases: read the registry of router devices, queue
 * management commands (validated against the driver's capabilities), and keep
 * reboot schedules.
 */
@Injectable()
export class RouterManagementService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: RouterManagementRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async listDevices(context: RequestContext, siteId: string): Promise<RouterManagedDevice[]> {
    assertCan(context.role, 'router', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) =>
      this.repository.listDevices(client, context.tenantId, siteId),
    );
  }

  async getDevice(context: RequestContext, deviceId: string): Promise<RouterManagedDevice> {
    assertCan(context.role, 'router', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const device = await this.repository.getDevice(client, context.tenantId, deviceId);
      if (!device) throw new NotFoundException('Device not found');
      return device;
    });
  }

  async createCommand(context: RequestContext, input: CreateCommandInput): Promise<RouterCommand> {
    assertCan(context.role, 'router', 'create');
    if (CONFIRM_REQUIRED.includes(input.action) && input.confirm !== true) {
      throw new BadRequestException(`Action '${input.action}' needs an explicit confirm from the requester`);
    }
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const device = await this.repository.getDevice(client, context.tenantId, input.deviceId);
      if (!device) throw new NotFoundException('Device not found');

      const capabilityKey = ACTION_CAPABILITY[input.action];
      if (!device.capabilities[capabilityKey]) {
        throw new ConflictException(
          `Action '${input.action}' is not supported by driver '${device.driver}'`,
        );
      }

      const idempotencyKey = input.idempotencyKey ?? crypto.randomUUID();
      const existing = await this.repository.findCommandByIdempotencyKey(
        client,
        context.tenantId,
        idempotencyKey,
      );
      if (existing) return existing;

      return this.repository.insertCommand(client, {
        tenantId: context.tenantId,
        siteId: device.siteId,
        deviceId: device.id,
        idempotencyKey,
        action: input.action,
        payload: input.payload ?? {},
        requestedBy: context.userId,
      });
    });
  }

  async listCommands(context: RequestContext, siteId: string): Promise<RouterCommand[]> {
    assertCan(context.role, 'router', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) =>
      this.repository.listCommands(client, context.tenantId, siteId),
    );
  }

  async getCommand(context: RequestContext, commandId: string): Promise<RouterCommand> {
    assertCan(context.role, 'router', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const command = await this.repository.getCommand(client, context.tenantId, commandId);
      if (!command) throw new NotFoundException('Command not found');
      return command;
    });
  }

  async listSchedules(context: RequestContext, siteId: string): Promise<RouterSchedule[]> {
    assertCan(context.role, 'router', 'read');
    return this.db.withTenantContext(claimsFor(context), async (client) =>
      this.repository.listSchedules(client, context.tenantId, siteId),
    );
  }

  async createSchedule(context: RequestContext, input: CreateScheduleInput): Promise<RouterSchedule> {
    assertCan(context.role, 'router', 'create');
    return this.db.withTenantContext(claimsFor(context), async (client) => {
      const device = await this.repository.getDevice(client, context.tenantId, input.deviceId);
      if (!device) throw new NotFoundException('Device not found');
      return this.repository.insertSchedule(client, {
        tenantId: context.tenantId,
        siteId: device.siteId,
        deviceId: device.id,
        cron: input.cron,
        timezone: input.timezone,
        enabled: input.enabled,
        createdBy: context.userId,
      });
    });
  }
}
