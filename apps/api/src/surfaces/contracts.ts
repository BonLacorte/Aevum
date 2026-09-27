import { ApiProperty } from '@nestjs/swagger';
import { PageInfo } from '../core/contracts';
export class SurfaceItemDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String }) title!: string;
  @ApiProperty({ type: String }) status!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) targetDate!:
    string | null;
  @ApiProperty({
    enum: ['Today', 'Upcoming', 'Past target date'],
    nullable: true,
  })
  targetDateLabel!: string | null;
  @ApiProperty({ type: String, nullable: true }) goalId!: string | null;
  @ApiProperty({ type: String, nullable: true }) goalTitle!: string | null;
  @ApiProperty({ type: String }) href!: string;
}
export class TodayDto {
  @ApiProperty({ type: String }) timezone!: string;
  @ApiProperty({ type: String, format: 'date' }) localDate!: string;
  @ApiProperty({ type: [SurfaceItemDto] }) goals!: SurfaceItemDto[];
  @ApiProperty({ type: [SurfaceItemDto] }) projects!: SurfaceItemDto[];
}
export class TimelineEntryDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['GOAL', 'PROJECT'] }) kind!: string;
  @ApiProperty({ enum: ['CREATED', 'CURRENT_STATUS'] }) event!: string;
  @ApiProperty({ type: String }) title!: string;
  @ApiProperty({ type: String }) currentStatus!: string;
  @ApiProperty({ type: String, format: 'date-time' }) occurredAt!: string;
  @ApiProperty({ type: String }) href!: string;
}
export class TimelineDto {
  @ApiProperty({ type: [TimelineEntryDto] }) data!: TimelineEntryDto[];
  @ApiProperty({ type: PageInfo }) page!: PageInfo;
  @ApiProperty({ type: String }) timezone!: string;
}
