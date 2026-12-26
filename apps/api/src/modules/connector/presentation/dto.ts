import { IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';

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

  /**
   * The consent the agent believes it ran under. The server does not take this on trust - it
   * re-reads the site's consent in the service - but the field is part of the report the agent
   * sends, and rejecting the whole run because it said so lost every scan the agent made.
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  consentId?: string;

  /**
   * The machine's own clock reading when the run started, so a skewed clock is a recorded fact
   * rather than something to infer from timestamps that are all shifted.
   */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  agentClockAtStart?: string;
}

export class ObservationsDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  batchId?: string;

  /**
   * The run key the agent filed this batch under. The route names the run too; the agent sends
   * both, and the whole batch was rejected while this field was not declared here.
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  runId?: string;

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

  /** The sentence that goes with the code, so the panel can show the reason. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  lastErrorMessage?: string;

  @IsString()
  @Length(1, 40)
  agentVersion!: string;

  /** The last scan this machine completed, so a heartbeat alone says whether it is scanning. */
  @IsOptional()
  @IsString()
  @Length(1, 100)
  lastRunKey?: string;

  /** How many devices that scan identified. Zero is a fact, not an absence. */
  @IsOptional()
  @IsInt()
  @Min(0)
  devicesIdentified?: number;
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
