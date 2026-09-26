import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class GenerationCreate {
  @ApiProperty({ type: String, format: 'uuid' })
  @IsUUID()
  userMessageId!: string;
}
export class AttemptSummary {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) userMessageId!: string | null;
  @ApiProperty({ enum: ['GENERATING', 'COMPLETED', 'FAILED', 'CANCELLED'] })
  status!: string;
  @ApiProperty({ type: String, nullable: true }) assistantMessageId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) failureCode!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) startedAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) deadlineAt!: string;
}
export class GenerationStateResponse {
  @ApiProperty({ type: AttemptSummary, nullable: true })
  activeAttempt!: AttemptSummary | null;
  @ApiProperty({ type: AttemptSummary, nullable: true })
  latestAttempt!: AttemptSummary | null;
  @ApiProperty({ type: String, nullable: true }) userMessageId!: string | null;
  @ApiProperty({ type: Boolean }) eligible!: boolean;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty({ type: Number }) reconcileAfterMs!: number;
}
export type GenerationEvent = {
  type:
    | 'started'
    | 'context'
    | 'text_delta'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'generated_but_not_saved'
    | 'save_status_unconfirmed';
  requestId: string;
  generationAttemptId: string;
  userMessageId?: string;
  assistantMessageId?: string | null;
  text?: string;
  code?: string;
  retryable?: boolean;
  retrievalStatus?: 'COMPLETED' | 'DEGRADED' | 'UNAVAILABLE';
  retrievalMode?: 'HYBRID' | 'LEXICAL_ONLY' | 'NONE';
  preparedEvidenceCount?: number;
};
export class GenerationEventDto {
  @ApiProperty({
    enum: [
      'started',
      'context',
      'text_delta',
      'completed',
      'failed',
      'cancelled',
      'generated_but_not_saved',
      'save_status_unconfirmed',
    ],
  })
  type!: string;
  @ApiProperty({ type: String }) requestId!: string;
  @ApiProperty({ type: String }) generationAttemptId!: string;
  @ApiPropertyOptional({ type: String }) userMessageId?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) assistantMessageId?:
    string | null;
  @ApiPropertyOptional({ type: String }) text?: string;
  @ApiPropertyOptional({ type: String }) code?: string;
  @ApiPropertyOptional({ type: Boolean }) retryable?: boolean;
  @ApiPropertyOptional({ enum: ['COMPLETED', 'DEGRADED', 'UNAVAILABLE'] })
  retrievalStatus?: string;
  @ApiPropertyOptional({ enum: ['HYBRID', 'LEXICAL_ONLY', 'NONE'] })
  retrievalMode?: string;
  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: 50,
    description:
      'Preparation-time count; durable Sources count may later decrease.',
  })
  preparedEvidenceCount?: number;
}
