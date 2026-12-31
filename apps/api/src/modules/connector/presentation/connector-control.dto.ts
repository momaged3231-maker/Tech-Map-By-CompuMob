import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';

/**
 * What the server may ask a connector to do. Nothing else is accepted.
 *
 * The two device kinds carry what to change, never how to get in: the router's credentials stay
 * on the connector, in its own configuration, and are not part of an order.
 */
export const COMMAND_KINDS = [
  'scan',
  'report',
  'restart',
  'update',
  'device_rename',
  'device_wifi',
] as const;
export type CommandKindDto = (typeof COMMAND_KINDS)[number];

export class QueueCommandDto {
  @IsIn(COMMAND_KINDS)
  kind!: CommandKindDto;

  /** Only meaningful for an update: which published build. Omitted means the newest. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  version?: string;

  /** The router's device key, as the connector stores it. Required by both device kinds. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceKey?: string;

  /** The MAC address of the device to rename. Required by device_rename. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  mac?: string;

  /** The new name. Required by device_rename. */
  @IsOptional()
  @IsString()
  @Length(1, 80)
  name?: string;

  /** The new network name. Required by device_wifi unless a new password is given. */
  @IsOptional()
  @IsString()
  @Length(1, 32)
  ssid?: string;

  /** The new Wi-Fi key. Required by device_wifi unless a new SSID is given. */
  @IsOptional()
  @IsString()
  @Length(8, 63)
  wifiPassword?: string;

  /** Which wireless interface, when the router has more than one. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  wirelessInterface?: string;
}

export class CommandResultDto {
  @IsIn(['succeeded', 'failed'])
  status!: 'succeeded' | 'failed';

  @IsOptional()
  @IsString()
  @MaxLength(60)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}

export class UploadReportDto {
  @IsOptional()
  @IsUUID()
  commandId?: string;

  @IsString()
  @Length(1, 40)
  agentVersion!: string;

  @IsOptional()
  @IsObject()
  summary?: Record<string, unknown>;

  @IsObject()
  payload!: Record<string, unknown>;
}

export class PublishReleaseDto {
  @IsString()
  @Matches(/^\d+\.\d+\.\d+$/, { message: 'A version looks like 1.2.3' })
  version!: string;

  @IsString()
  @Matches(/^https:\/\/\S+$/, { message: 'The download link must be https' })
  @MaxLength(500)
  downloadUrl!: string;

  @IsString()
  @Matches(/^[0-9a-fA-F]{64}$/, { message: 'The checksum is the SHA-256 of the installer, 64 hex characters' })
  sha256!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ListQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
