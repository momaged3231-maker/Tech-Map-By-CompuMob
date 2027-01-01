import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  INTERFACE_KINDS,
  type AssetCategory,
  type AssetSpecs,
  type AssetStatus,
  type InterfaceKind,
} from '@techmap/contracts';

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

  /**
   * The model as typed, for a device whose exact model is not in the list. Ignored when a model
   * row is picked: an asset carries one or the other, and the database refuses both.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  modelText?: string | null;
  /** The place inside the site where the device stands. Optional: a device can be documented before its room is. */
  @IsOptional()
  @IsUUID()
  locationId?: string | null;


  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  /** Defaults to `other` so an older client and the CSV import keep working. */
  @IsOptional()
  @IsIn(ASSET_CATEGORIES)
  category?: AssetCategory;

  /** The per-category fields; the API checks them against ASSET_SPEC_FIELDS. */
  @IsOptional()
  @IsObject()
  specs?: AssetSpecs;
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

  /**
   * The model as typed, for a device whose exact model is not in the list. Ignored when a model
   * row is picked: an asset carries one or the other, and the database refuses both.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  modelText?: string | null;

  /** The place inside the site where the device stands. Send null to clear it. */
  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  /** Replaces the whole set of per-category fields; a field left out is cleared. */
  @IsOptional()
  @IsObject()
  specs?: AssetSpecs;
}

export class AssignChannelDto {
  /** The camera to put on the channel, or null to clear it. */
  @IsOptional()
  @IsUUID()
  cameraAssetId?: string | null;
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

  /**
   * Set only when the person was told another interface already has this address and chose
   * to record it anyway. Without it a duplicate is refused.
   */
  @IsOptional()
  @IsBoolean()
  acknowledgeConflict?: boolean;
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
