import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';

/** The four things the server may ask a connector to do. Nothing else is accepted. */
export const COMMAND_KINDS = ['scan', 'report', 'restart', 'update'] as const;
export type CommandKindDto = (typeof COMMAND_KINDS)[number];

export class QueueCommandDto {
  @IsIn(COMMAND_KINDS)
  kind!: CommandKindDto;

  /** Only meaningful for an update: which published build. Omitted means the newest. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  version?: string;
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
