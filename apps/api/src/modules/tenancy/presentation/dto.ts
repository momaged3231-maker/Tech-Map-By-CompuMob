import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** The company a person types, and optionally the address they want it stored under. */
export class CreateCompanyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  /** Usually omitted: the API derives it from the name. Lowercase letters, digits, hyphens. */
  @IsOptional()
  @IsString()
  @MaxLength(48)
  @Matches(/^[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/, {
    message: 'Use lowercase letters, digits and hyphens, starting and ending with a letter or digit',
  })
  slug?: string;
}
