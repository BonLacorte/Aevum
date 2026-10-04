import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PageQuery, PageInfo } from '../core/contracts';
import { Problem } from '../http/problem';
import type { RetrievalRequest } from './retrieval';

export class SearchQuery extends PageQuery {
  @ApiProperty({ type: String, maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  q!: string;
  @ApiPropertyOptional({
    type: String,
    description:
      'Comma-separated MEMORY, MESSAGE, GOAL, PROJECT, JOURNAL; omitted means all.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  sourceTypes?: string;
  @ApiPropertyOptional({
    type: String,
    description: 'Comma-separated ACTIVE, ARCHIVED, SUPERSEDED.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  memoryStatuses?: string;
  @ApiPropertyOptional({
    type: String,
    description: 'Comma-separated ACTIVE, COMPLETED, ABANDONED.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  goalStatuses?: string;
  @ApiPropertyOptional({
    type: String,
    description: 'Comma-separated ACTIVE, PAUSED, COMPLETED, ARCHIVED.',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  projectStatuses?: string;
  @ApiPropertyOptional({ enum: ['active', 'archived', 'all'] })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['active', 'archived', 'all'])
  conversationStatus?: 'active' | 'archived' | 'all';
}
function values<T extends string>(
  input: string | undefined,
  allowed: readonly T[],
): T[] {
  const result = input === undefined ? [...allowed] : input.split(',');
  if (!result.length || result.some((v) => !allowed.includes(v as T)))
    throw new Problem(422, 'VALIDATION_FAILED', 'Invalid Search filter.');
  return [...new Set(result)].sort() as T[];
}
export function searchFilters(q: SearchQuery) {
  const sourceTypes = values(q.sourceTypes, [
    'MEMORY',
    'MESSAGE',
    'GOAL',
    'PROJECT',
    'JOURNAL',
  ] as const);
  for (const [kind, filter] of [
    ['MEMORY', q.memoryStatuses],
    ['GOAL', q.goalStatuses],
    ['PROJECT', q.projectStatuses],
    ['MESSAGE', q.conversationStatus],
  ] as const) {
    if (filter !== undefined && !sourceTypes.includes(kind))
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'A status filter requires its source type.',
      );
  }
  return {
    sourceTypes,
    memoryStatuses: values(q.memoryStatuses, [
      'ACTIVE',
      'ARCHIVED',
      'SUPERSEDED',
    ] as const),
    goalStatuses: values(q.goalStatuses, [
      'ACTIVE',
      'COMPLETED',
      'ABANDONED',
    ] as const),
    projectStatuses: values(q.projectStatuses, [
      'ACTIVE',
      'PAUSED',
      'COMPLETED',
      'ARCHIVED',
    ] as const),
    conversationStatus: q.conversationStatus ?? 'all',
  } satisfies Partial<RetrievalRequest>;
}
export class SearchResultDto {
  @ApiProperty({ enum: ['MEMORY', 'MESSAGE', 'GOAL', 'PROJECT', 'JOURNAL'] })
  kind!: string;
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date' }) entryDate?: string;
  @ApiPropertyOptional({ type: [String] }) tags?: string[];
  @ApiProperty({ type: String }) snippet!: string;
  @ApiProperty({ type: String, nullable: true }) status!: string | null;
  @ApiProperty({ enum: ['USER', 'ASSISTANT'], nullable: true }) role!:
    string | null;
  @ApiProperty({ type: Boolean, nullable: true }) archived!: boolean | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updatedAt!: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) targetDate!:
    string | null;
  @ApiProperty({ type: String }) href!: string;
}
export class SearchRetrievalDto {
  @ApiProperty({ enum: ['COMPLETED', 'DEGRADED'] }) status!: string;
  @ApiProperty({ enum: ['HYBRID', 'LEXICAL_ONLY'] }) mode!: string;
}
export class SearchResponseDto {
  @ApiProperty({ type: [SearchResultDto] }) data!: SearchResultDto[];
  @ApiProperty({ type: PageInfo }) page!: PageInfo;
  @ApiProperty({ type: SearchRetrievalDto }) retrieval!: SearchRetrievalDto;
  @ApiProperty({ type: String, nullable: true }) notice!: string | null;
}
