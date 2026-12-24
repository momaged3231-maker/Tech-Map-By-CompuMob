import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { MAX_SEARCH_LIMIT } from '../application/search.service';

/**
 * The search query, declared as a class so the global ValidationPipe can reject a bad
 * one before the service sees it: a one-character term, a limit outside 1..50, or a
 * body-shaped value on a GET.
 */
export class SearchQueryDto {
  @IsString()
  @Length(2, 200, { message: 'q must be between 2 and 200 characters.' })
  q!: string;

  /** Comma-separated: asset, site, customer, network, document. Omitted means all. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  types?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_SEARCH_LIMIT)
  limit?: number;
}
