import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LifecycleCoordinator } from '../lifecycle/coordinator';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { HealthResponseDto } from './health-response.dto';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(LifecycleCoordinator) private lifecycle: LifecycleCoordinator,
  ) {}
  @Public()
  @Get('ready')
  @ApiServiceUnavailableResponse({
    description:
      'Local persistence is not ready, or shutdown has begun. Body: status=not_ready, service=aevum-api.',
  })
  @ApiOperation({
    summary: 'Local persistence readiness; never probes external providers.',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['status', 'service'],
      properties: {
        status: { type: 'string', enum: ['ready', 'not_ready'] },
        service: { type: 'string', enum: ['aevum-api'] },
      },
    },
  })
  async readiness(@Res({ passthrough: true }) response: Response) {
    const ready = await this.lifecycle.check();
    response.status(ready ? 200 : 503).setHeader('Cache-Control', 'no-store');
    return { status: ready ? 'ready' : 'not_ready', service: 'aevum-api' };
  }
  @Public()
  @Get()
  @ApiOperation({
    summary: 'API liveness only; does not assert database readiness.',
  })
  @ApiOkResponse({ type: HealthResponseDto })
  getHealth(): HealthResponseDto {
    return new HealthResponseDto();
  }
}
