import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ASSET_STATUSES, INTERFACE_KINDS, type AssetStatus, type InterfaceKind } from '@techmap/contracts';

export class ImportAssetsDto {
  /**
   * The file's text. A spreadsheet of a few hundred rows is well under this; the cap
   * is here so a mistaken upload of something enormous is refused before parsing.
   */
  @IsString()
  @MinLength(1)
  @MaxLength(512 * 1024)
  csv!: string;
}

export class CreateAssetDto {
  @IsUUID()
  siteId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @IsIn(ASSET_STATUSES)
  status!: AssetStatus;

  @IsOptional()
  @IsUUID()
  manufacturerId?: string | null;

  @IsOptional()
  @IsUUID()
  modelId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class UpdateAssetDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(ASSET_STATUSES)
  status?: AssetStatus;

  @IsOptional()
  @IsUUID()
  manufacturerId?: string | null;

  @IsOptional()
  @IsUUID()
  modelId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export class CreateManufacturerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class CreateDeviceModelDto {
  @IsUUID()
  manufacturerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class CreateInterfaceDto {
  @IsUUID()
  assetId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @Matches(/^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/, { message: 'macAddress must be six colon-separated hex pairs' })
  macAddress?: string | null;

  @IsOptional()
  @IsIn(INTERFACE_KINDS)
  kind?: InterfaceKind;
}

export class UpdateInterfaceDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Matches(/^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/, { message: 'macAddress must be six colon-separated hex pairs' })
  macAddress?: string | null;

  @IsOptional()
  @IsIn(INTERFACE_KINDS)
  kind?: InterfaceKind;
}

export class CreateAddressDto {
  @IsUUID()
  interfaceId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(64)
  address!: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateAddressDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  address?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
