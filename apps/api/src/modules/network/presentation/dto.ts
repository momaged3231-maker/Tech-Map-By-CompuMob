import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CONNECTION_KINDS, NETWORK_KINDS, type ConnectionKind, type NetworkKind } from '@techmap/contracts';

export class CreateVlanDto {
  @IsUUID()
  siteId!: string;

  @IsInt()
  @Min(1)
  @Max(4094)
  vlanNumber!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class UpdateVlanDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4094)
  vlanNumber?: number;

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

export class CreateNetworkDto {
  @IsOptional()
  @IsUUID()
  siteId?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsIn(NETWORK_KINDS)
  kind!: NetworkKind;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class UpdateNetworkDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(NETWORK_KINDS)
  kind?: NetworkKind;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
}

export class CreateSegmentDto {
  @IsUUID()
  networkId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(64)
  cidr!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  gateway?: string | null;

  @IsOptional()
  @IsUUID()
  vlanId?: string | null;
}

export class UpdateSegmentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  cidr?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  gateway?: string | null;

  @IsOptional()
  @IsUUID()
  vlanId?: string | null;
}

export class AddSegmentMemberDto {
  @IsOptional()
  @IsUUID()
  interfaceId?: string | null;

  @IsOptional()
  @IsUUID()
  assetId?: string | null;
}

export class ConnectionEndpointDto {
  @IsOptional()
  @IsUUID()
  interfaceId?: string | null;

  @IsOptional()
  @IsUUID()
  assetId?: string | null;
}

export class CreateConnectionDto {
  @IsOptional()
  @IsIn(CONNECTION_KINDS)
  kind?: ConnectionKind;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConnectionEndpointDto)
  endpoints!: ConnectionEndpointDto[];
}

export class UpdateConnectionDto {
  @IsOptional()
  @IsIn(CONNECTION_KINDS)
  kind?: ConnectionKind;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}
