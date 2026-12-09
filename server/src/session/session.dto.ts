import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { VIA, Via } from '../visits/visit.schema';

export class NavigateDto {
  @IsString() @MaxLength(2000) address: string;
  @IsIn(VIA) via: Via;
  /** The session rev the client last saw; a mismatch means another tab moved. */
  @IsOptional() @IsInt() rev?: number;
}

export class SearchDto {
  @IsString() @MaxLength(500) q: string;
  @IsOptional() @IsInt() rev?: number;
}

export class MoveDto {
  @IsOptional() @IsInt() rev?: number;
}

export class ScrollDto {
  @IsString() entryId: string;
  @IsNumber() @Min(0) @Max(100_000_000) y: number;
}
