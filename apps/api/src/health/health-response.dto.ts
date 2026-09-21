import type { HealthResponse } from '@aevum/shared';
import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto implements HealthResponse {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status = 'ok' as const;

  @ApiProperty({ enum: ['aevum-api'], example: 'aevum-api' })
  service = 'aevum-api' as const;
}
