import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * A credential as it arrives. The secret is write-only: no response type in this
 * module has a field for it except the reveal, which is its own endpoint.
 */
export class CredentialInputDto {
  @ApiProperty({ description: 'What this login is for, e.g. "Web admin" or "ONVIF"', maxLength: 80 })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Matches(/\S/, { message: 'label must contain a visible character' })
  label!: string;

  @ApiProperty({ description: 'The username the device expects', maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  @Matches(/\S/, { message: 'username must contain a visible character' })
  username!: string;

  @ApiProperty({ description: 'The password. Stored encrypted; never returned by a list', maxLength: 512 })
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  secret!: string;
}
