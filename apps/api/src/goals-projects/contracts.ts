import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsString, IsUUID, ValidateIf } from 'class-validator';
import { PageQuery } from '../core/contracts';
import { Problem } from '../http/problem';
import type { Goal, Project } from '../generated/prisma/client';
export const GOAL_STATUSES = ['ACTIVE', 'COMPLETED', 'ABANDONED'] as const;
export const PROJECT_STATUSES = [
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'ARCHIVED',
] as const;
export class RelationBodyPipe {
  transform(value: unknown): void {
    if (
      value !== undefined &&
      (value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.keys(value).length)
    )
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'Memory membership requests have no body fields.',
      );
  }
}
class TextFields {
  @ApiPropertyOptional({ type: String, maxLength: 200 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  title?: string;
  @ApiPropertyOptional({ type: String, maxLength: 20000 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  description?: string;
}
export class GoalPatch extends TextFields {
  @ApiPropertyOptional({ enum: GOAL_STATUSES })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(GOAL_STATUSES)
  status?: Goal['status'];
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  targetDate?: string | null;
}
export class GoalCreate extends GoalPatch {}
export class ProjectPatch extends TextFields {
  @ApiPropertyOptional({ enum: PROJECT_STATUSES })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(PROJECT_STATUSES)
  status?: Project['status'];
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  goalId?: string;
}
export class ProjectCreate extends ProjectPatch {}
export class GoalQuery extends PageQuery {
  @ApiPropertyOptional({
    enum: ['active', 'completed', 'abandoned', 'all'],
    default: 'active',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['active', 'completed', 'abandoned', 'all'])
  status?: 'active' | 'completed' | 'abandoned' | 'all';
}
export class ProjectQuery extends PageQuery {
  @ApiPropertyOptional({
    enum: ['active-paused', 'active', 'paused', 'completed', 'archived', 'all'],
    default: 'active-paused',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['active-paused', 'active', 'paused', 'completed', 'archived', 'all'])
  status?:
    'active-paused' | 'active' | 'paused' | 'completed' | 'archived' | 'all';
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  goalId?: string;
}
export function validateText(body: TextFields, create = false) {
  if (
    (create && body.title === undefined) ||
    (body.title !== undefined &&
      (!body.title.trim() || [...body.title.trim()].length > 200)) ||
    (body.description !== undefined && [...body.description].length > 20000)
  )
    throw new Problem(
      422,
      'VALIDATION_FAILED',
      'Title must have 1–200 characters after trim; description at most 20,000.',
    );
  if (!create && Object.values(body).every((v) => v === undefined))
    throw new Problem(422, 'VALIDATION_FAILED', 'Supply an editable field.');
}
export function targetDate(value: string | null | undefined) {
  if (value == null) return value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    throw new Problem(422, 'VALIDATION_FAILED', 'Use a valid YYYY-MM-DD date.');
  const d = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw new Problem(422, 'VALIDATION_FAILED', 'Use a valid YYYY-MM-DD date.');
  return d;
}
export const goalView = (g: Goal) => ({
  id: g.id,
  title: g.title,
  description: g.description,
  status: g.status,
  targetDate: g.targetDate?.toISOString().slice(0, 10) ?? null,
  statusChangedAt: g.statusChangedAt.toISOString(),
  version: g.version,
  createdAt: g.createdAt.toISOString(),
  updatedAt: g.updatedAt.toISOString(),
});
export const projectView = (p: Project) => ({
  id: p.id,
  goalId: p.goalId,
  title: p.title,
  description: p.description,
  status: p.status,
  statusChangedAt: p.statusChangedAt.toISOString(),
  version: p.version,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});
