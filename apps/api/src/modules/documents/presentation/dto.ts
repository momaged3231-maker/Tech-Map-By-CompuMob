import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { DOCUMENT_KINDS, type DocumentKind } from '@techmap/contracts';

export class UploadDocumentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsIn(DOCUMENT_KINDS)
  kind?: DocumentKind;
}

export class CreateDocumentLinkDto {
  @IsOptional()
  @IsUUID()
  assetId?: string | null;

  @IsOptional()
  @IsUUID()
  siteId?: string | null;
}

/** A replacement keeps the old title and kind unless the caller says otherwise. */
export class ReplaceDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsIn(DOCUMENT_KINDS)
  kind?: DocumentKind;
}
