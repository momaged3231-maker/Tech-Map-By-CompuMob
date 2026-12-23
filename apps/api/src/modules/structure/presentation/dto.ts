import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { LOCATION_KINDS, type LocationKind } from '@techmap/contracts';

export class CreateProjectDto {
  @IsUUID()
  customerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class LinkSiteDto {
  @IsUUID()
  siteId!: string;
}

export class RenameSiteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class CreateLocationDto {
  @IsUUID()
  siteId!: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @IsOptional()
  @IsIn(LOCATION_KINDS)
  kind?: LocationKind;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class UpdateLocationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}
