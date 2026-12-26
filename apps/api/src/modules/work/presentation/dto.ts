import { IsDateString, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateVisitDto {
  @IsUUID()
  siteId!: string;

  /** The day the visit happened, as YYYY-MM-DD. Defaults to today. */
  @IsOptional()
  @IsDateString()
  performedOn?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  summary!: string;
}

export class OpenFaultDto {
  @IsOptional()
  @IsUUID()
  siteId?: string;

  @IsOptional()
  @IsUUID()
  assetId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  symptom!: string;
}

export class CloseFaultDto {
  @IsUUID()
  visitId!: string;
}
