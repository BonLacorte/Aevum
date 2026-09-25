import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import { PageQuery } from '../core/contracts';
import { MEMORY_TYPES } from './domain';
import type { Memory, MemoryVersion, Job } from '../generated/prisma/client';
import type {
  MemoryView,
  MemoryVersionView,
  MemoryProcessing,
} from '@aevum/shared';

export class MemoryCorrection {
  @ApiProperty({ enum: MEMORY_TYPES })
  @IsIn(MEMORY_TYPES)
  type!: (typeof MEMORY_TYPES)[number];
  @ApiProperty({
    type: String,
    description:
      'Nonempty content; configurable maximum, default 2000 characters.',
  })
  @IsString()
  @Matches(/\S/u)
  content!: string;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date' })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  validFrom?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date' })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  validUntil?: string | null;
}
export class MemoryCreate extends MemoryCorrection {
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1, maximum: 5 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(1)
  @Max(5)
  userImportance?: number | null;
}
export class MemoryPatch {
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1, maximum: 5 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsInt()
  @Min(1)
  @Max(5)
  userImportance?: number | null;
  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  archived?: boolean;
}
export class MemoryQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['active', 'archived', 'superseded', 'all'] })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['active', 'archived', 'superseded', 'all'])
  status?: 'active' | 'archived' | 'superseded' | 'all';
  @ApiPropertyOptional({ enum: MEMORY_TYPES })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(MEMORY_TYPES)
  type?: (typeof MEMORY_TYPES)[number];
}
export class EmptyRetry {}
export const versionView = (v: MemoryVersion): MemoryVersionView => ({
  id: v.id,
  version: v.version,
  type: v.type,
  content: v.content,
  aiImportance: v.aiImportance,
  confidence: Number(v.confidence),
  validFrom: v.validFrom?.toISOString().slice(0, 10) ?? null,
  validUntil: v.validUntil?.toISOString().slice(0, 10) ?? null,
  authorKind: v.authorKind,
  createdAt: v.createdAt.toISOString(),
});
export function memoryView(
  m: Memory & { activeVersion: MemoryVersion | null },
): MemoryView {
  if (!m.activeVersion) throw new Error('Memory integrity violation');
  return {
    id: m.id,
    status: m.status,
    version: m.version,
    activeVersion: versionView(m.activeVersion),
    userImportance: m.userImportance,
    effectiveImportance: m.userImportance ?? m.activeVersion.aiImportance,
    supersededByMemoryId: m.supersededByMemoryId,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}
export const processingView = (
  j: Job | null,
  cooldown: number,
): MemoryProcessing | null =>
  j
    ? {
        status: j.status,
        version: j.version,
        candidateCount: j.candidateCount,
        retryAvailableAt:
          j.status === 'FAILED'
            ? new Date(
                Math.max(
                  j.completedAt?.getTime() ?? 0,
                  (j.lastRetriedAt?.getTime() ?? 0) + cooldown,
                ),
              ).toISOString()
            : null,
      }
    : null;
