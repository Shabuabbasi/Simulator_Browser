import { IsOptional, IsString, MaxLength } from 'class-validator';

export class PublishDto {
  @IsString() address: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsString() html: string;
  @IsString() authorId: string;
}

export class PreviewDto {
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsString() html: string;
}
