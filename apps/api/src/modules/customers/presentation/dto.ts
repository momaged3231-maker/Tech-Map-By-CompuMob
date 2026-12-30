import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCustomerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  /** The client's mobile. Optional: most records are opened before anyone has it. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  mobile?: string | null;

  /** An address, or a Google Maps link. Coordinates are read out of the link when present. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  locationText?: string | null;
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  mobile?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  locationText?: string | null;
}

export class CreateSiteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}
