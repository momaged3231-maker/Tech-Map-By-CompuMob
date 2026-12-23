import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCustomerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class RenameCustomerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}

export class CreateSiteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;
}
