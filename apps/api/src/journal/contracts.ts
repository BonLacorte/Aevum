import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsString, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { journalTags } from '@aevum/shared';
import { PageQuery } from '../core/contracts';
import { targetDate } from '../goals-projects/contracts';
import { Problem } from '../http/problem';
import type { JournalEntryVersion } from '../generated/prisma/client';
export class JournalPatch {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  title?: string | null;
  @ApiPropertyOptional({ type: String, maxLength: 20000 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  body?: string;
  @ApiPropertyOptional({ type: String, format: 'date' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  entryDate?: string;
  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
export class JournalCreate extends JournalPatch {
  @ApiProperty({ type: String, maxLength: 20000 })
  @IsString()
  declare body: string;
}
export class JournalQuery extends PageQuery {
  @ApiPropertyOptional({ type: String, format: 'date' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  dateFrom?: string;
  @ApiPropertyOptional({ type: String, format: 'date' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  dateTo?: string;
  @ApiPropertyOptional({ type: [String] })
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @IsString({ each: true })
  tag?: string[];
}
export function fields(b: JournalPatch) {
  if (!Object.values(b).some((v) => v !== undefined))
    throw new Problem(422, 'VALIDATION_FAILED', 'Supply an editable field.');
  const title = b.title === undefined ? undefined : b.title?.trim() || null;
  if (
    (title && [...title].length > 200) ||
    (b.body !== undefined && (!b.body.trim() || [...b.body].length > 20000))
  )
    throw new Problem(
      422,
      'VALIDATION_FAILED',
      'Title permits 200 characters; body requires 1–20,000 characters.',
    );
  let tags;
  try {
    tags = b.tags === undefined ? undefined : journalTags(b.tags);
  } catch {
    throw new Problem(
      422,
      'VALIDATION_FAILED',
      'Use up to 20 nonempty tags of at most 50 characters.',
    );
  }
  return { title, body: b.body, entryDate: targetDate(b.entryDate), ...tags };
}
export function snapshot(v: JournalEntryVersion) {
  return {
    id: v.id,
    ordinal: v.ordinal,
    entryDate: v.entryDate.toISOString().slice(0, 10),
    title: v.title,
    body: v.body,
    tags: v.tags,
    createdAt: v.createdAt.toISOString(),
  };
}
export function history(v: JournalEntryVersion) {
  const { body: _body, ...result } = snapshot(v);
  void _body;
  return result;
}
export function localDate(now: Date, timezone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return new Date(`${get('year')}-${get('month')}-${get('day')}T00:00:00Z`);
}
