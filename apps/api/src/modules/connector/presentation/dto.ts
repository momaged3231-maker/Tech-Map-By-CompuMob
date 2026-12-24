import { ArrayNotEmpty, IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';

export class EnrollDto {
  /** The 8-character code, typed by a person: separators and case are forgiven. */
  @IsString()
  @Length(4, 40)
  code!: string;

  @IsString()
  @Length(1, 200)
  machineName!: string;

  @IsString()
  @Length(1, 40)
  agentVersion!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  osVersion?: string;
}

export class StartRunDto {
  /** The agent's own run id. It is the idempotency key for the whole run. */
  @IsString()
  @Length(1, 100)
  runId!: string;

  @IsString()
  startedAt!: string;

  @IsOptional()
  @IsString()
  finishedAt?: string;

  @IsString()
  @Length(1, 40)
  agentVersion!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subnets?: string[];

  @IsOptional()
  @IsObject()
  stats?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  gaps?: unknown[];
}

export class ObservationsDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  batchId?: string;

  /**
   * Items are validated one by one in the service, not here: a batch is allowed to
   * contain an observation the server cannot use, and the reply reports how many and
   * which keys. Rejecting the whole batch over one bad item would make a bug in the
   * agent wedge the queue, which §7.6 explicitly says must not happen.
   */
  @IsArray()
  observations!: unknown[];
}

export class HandshakeDto {
  @IsString()
  @Length(1, 40)
  agentVersion!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  spoolDepth?: number;

  @IsOptional()
  @IsString()
  lastRunAt?: string;
}

export class HeartbeatDto {
  @IsString()
  @Length(1, 40)
  state!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  spoolDepth?: number;

  @IsOptional()
  @IsString()
  oldestSpooledAt?: string;

  @IsOptional()
  @IsString()
  lastRunAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  lastErrorCode?: string;

  @IsString()
  @Length(1, 40)
  agentVersion!: string;
}

export class UpdateSiteDiscoveryDto {
  /** The tick: has the client agreed this site may be scanned? */
  @IsBoolean()
  allowed!: boolean;

  /** The ranges the agent may walk. Required when allowing, ignored when stopping. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subnets?: string[];
}

export class UpdateConnectorSettingsDto {
  /** D7: SNMP v2c is allowed but off by default; this is the admin's switch. */
  @IsBoolean()
  snmpV2cAllowed!: boolean;
}
