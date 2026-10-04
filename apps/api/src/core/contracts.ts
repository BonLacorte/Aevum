import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import type { User, Conversation, Message } from '../generated/prisma/client';

export class ProfilePatch {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 100 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(100)
  @Matches(/\S/u)
  displayName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2048 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUrl({
    protocols: ['https'],
    require_protocol: true,
    require_valid_protocol: true,
  })
  @MaxLength(2048)
  avatarUrl?: string | null;
  @ApiPropertyOptional({ type: String, maxLength: 100 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  timezone?: string;
  @ApiPropertyOptional({ type: String, maxLength: 100 })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  locale?: string;
}
export class ConversationCreate {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(200)
  @Matches(/\S/u)
  title?: string | null;
}
export class ConversationPatch extends ConversationCreate {
  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  archived?: boolean;
}
export class MessageCreate {
  @ApiProperty({ type: String, maxLength: 50000 })
  @IsString()
  @MaxLength(50000)
  @Matches(/\S/u)
  content!: string;
}
export class PageQuery {
  @ApiPropertyOptional({
    type: String,
    description: 'Positive integer, default 20, maximum 100 (configurable).',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^[1-9]\d*$/)
  limit?: string;
  @ApiPropertyOptional({ type: String })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(2048)
  cursor?: string;
}
export class ConversationQuery extends PageQuery {
  @ApiPropertyOptional({
    enum: ['active', 'archived', 'all'],
    default: 'active',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['active', 'archived', 'all'])
  status?: 'active' | 'archived' | 'all';
}
export class UserResponse {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String }) email!: string;
  @ApiProperty({ type: String, nullable: true }) displayName!: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
  @ApiProperty({ type: String }) timezone!: string;
  @ApiProperty({ type: String }) locale!: string;
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] }) status!: string;
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}
export class ConversationResponse {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty({ enum: ['USER', 'GENERATED'], nullable: true }) titleSource!:
    string | null;
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) lastActivityAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  archivedAt!: string | null;
}
export class MessageResponse {
  @ApiProperty({ type: Number }) sourceCount!: number;
  @ApiProperty({
    enum: ['COMPLETED', 'DEGRADED', 'UNAVAILABLE'],
    nullable: true,
  })
  retrievalStatus!: string | null;
  @ApiProperty({ enum: ['HYBRID', 'LEXICAL_ONLY', 'NONE'], nullable: true })
  retrievalMode!: string | null;
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, format: 'uuid' }) conversationId!: string;
  @ApiProperty({ enum: ['USER', 'ASSISTANT'] }) role!: string;
  @ApiProperty({ type: String }) content!: string;
  @ApiProperty({
    type: String,
    pattern: '^[1-9][0-9]*$',
    description:
      'Authoritative conversation order; decimal string to preserve bigint precision.',
  })
  sequence!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}
export class PageInfo {
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
}
export class ConversationList {
  @ApiProperty({ type: [ConversationResponse] }) data!: ConversationResponse[];
  @ApiProperty({ type: PageInfo }) page!: PageInfo;
}
export class MessageList {
  @ApiProperty({ type: [MessageResponse] }) data!: MessageResponse[];
  @ApiProperty({ type: PageInfo }) page!: PageInfo;
}
export const userResponse = (u: User): UserResponse => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
  avatarUrl: u.avatarUrl,
  timezone: u.timezone,
  locale: u.locale,
  status: u.status,
  version: u.version,
  createdAt: u.createdAt.toISOString(),
  updatedAt: u.updatedAt.toISOString(),
});
export const conversationResponse = (
  c: Conversation,
): ConversationResponse => ({
  id: c.id,
  title: c.title,
  titleSource: c.titleSource,
  version: c.version,
  createdAt: c.createdAt.toISOString(),
  updatedAt: c.updatedAt.toISOString(),
  lastActivityAt: c.lastActivityAt.toISOString(),
  archivedAt: c.archivedAt?.toISOString() ?? null,
});
export const messageResponse = (m: Message): MessageResponse => ({
  sourceCount: 0,
  retrievalStatus: null,
  retrievalMode: null,
  id: m.id,
  conversationId: m.conversationId,
  role: m.role,
  content: m.content,
  sequence: m.sequence.toString(),
  createdAt: m.createdAt.toISOString(),
});
export class GoalProjectSnapshotDto {
  @ApiProperty({ type: String }) title!: string;
  @ApiProperty({ type: String }) description!: string;
  @ApiProperty({ type: String }) status!: string;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date' })
  targetDate?: string | null;
}
export class JournalEvidenceSnapshotDto {
  @ApiProperty({ enum: ['JOURNAL'] }) kind!: 'JOURNAL';
  @ApiProperty({ type: String, format: 'date' }) entryDate!: string;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty({ type: String }) body!: string;
  @ApiProperty({ type: Boolean }) partial!: boolean;
}
export class ResponseSourceDto {
  @ApiProperty({ type: String, nullable: true }) journalEntryId!: string | null;
  @ApiProperty({ type: String, nullable: true }) journalEntryVersionId!:
    string | null;
  @ApiProperty({ type: Number, nullable: true }) journalMaterialRevision!:
    number | null;
  @ApiProperty({ type: Boolean, nullable: true }) journalPartial!:
    boolean | null;
  @ApiProperty({ type: Number, nullable: true }) journalBodyStart!:
    number | null;
  @ApiProperty({ type: Number, nullable: true }) journalBodyEnd!: number | null;
  @ApiProperty({ type: JournalEvidenceSnapshotDto, nullable: true })
  journalSnapshot!: JournalEvidenceSnapshotDto | null;
  @ApiProperty({ type: String, nullable: true }) goalId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) resourceVersion!:
    number | null;
  @ApiProperty({ type: Number, nullable: true }) currentResourceVersion!:
    number | null;
  @ApiProperty({ type: Boolean }) changedSinceResponse!: boolean;
  @ApiProperty({ type: GoalProjectSnapshotDto, nullable: true })
  snapshot!: GoalProjectSnapshotDto | null;
  @ApiProperty({ type: String }) label!: string;
  @ApiProperty({ enum: ['MEMORY', 'MESSAGE', 'GOAL', 'PROJECT', 'JOURNAL'] })
  kind!: string;
  @ApiProperty({ type: String }) text!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, nullable: true }) memoryId!: string | null;
  @ApiProperty({ type: String, nullable: true }) memoryVersionId!:
    string | null;
  @ApiProperty({ type: Number, nullable: true }) memoryVersion!: number | null;
  @ApiProperty({ type: String, nullable: true }) memoryType!: string | null;
  @ApiProperty({ type: Boolean }) historical!: boolean;
  @ApiProperty({ type: String, nullable: true }) validFrom!: string | null;
  @ApiProperty({ type: String, nullable: true }) validUntil!: string | null;
  @ApiProperty({ type: String, nullable: true }) messageId!: string | null;
  @ApiProperty({ type: String, nullable: true }) conversationId!: string | null;
  @ApiProperty({ type: String, nullable: true }) conversationTitle!:
    string | null;
}
export class SourcesResponseDto {
  @ApiProperty({ type: [ResponseSourceDto] }) data!: ResponseSourceDto[];
}
