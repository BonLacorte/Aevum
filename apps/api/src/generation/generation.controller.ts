import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiExtraModels,
  ApiHeader,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { once } from 'node:events';
import { LifecycleCoordinator } from '../lifecycle/coordinator';
import { ENVIRONMENT, type Environment } from '../config/environment';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { DtoPipe, UuidPipe } from '../http/validation';
import { GenerationService } from './generation.service';
import {
  GenerationCreate,
  GenerationEventDto,
  GenerationStateResponse,
} from './contracts';

@ApiTags('Generation')
@ApiExtraModels(GenerationEventDto)
@Controller('conversations/:conversationId')
export class GenerationController {
  constructor(
    @Inject(GenerationService) private readonly generation: GenerationService,
    @Inject(LifecycleCoordinator) private lifecycle: LifecycleCoordinator,
    @Inject(ENVIRONMENT) private env: Environment,
  ) {}

  @Get('generation-state')
  @ApiOkResponse({ type: GenerationStateResponse })
  state(
    @Req() request: AuthenticatedRequest,
    @Param('conversationId', new UuidPipe()) id: string,
  ) {
    return this.generation.state(request.auth, id);
  }

  @Post('generations')
  @ApiBody({ type: GenerationCreate })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Same-key replay never generates again. Explicit Retry uses a new key.',
  })
  @ApiProduces('application/x-ndjson')
  @ApiOkResponse({
    description:
      'One JSON event per line. completed requires a durable commit; generated_but_not_saved means confirmed failure; save_status_unconfirmed requires state reconciliation. Disconnect cancels generation.',
    content: {
      'application/x-ndjson': {
        schema: { $ref: getSchemaPath(GenerationEventDto) },
      },
    },
  })
  async generate(
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
    @Param('conversationId', new UuidPipe()) id: string,
    @Body(new DtoPipe(GenerationCreate)) body: GenerationCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      this.lifecycle.cancellation.signal,
    ]);
    const abort = () => controller.abort();
    const close = () => {
      if (!response.writableFinished) abort();
    };
    request.on('aborted', abort);
    response.on('close', close);
    try {
      const admission = await this.generation.admit(
        request.auth,
        id,
        body.userMessageId,
        key,
      );
      response.status(200).set({
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      });
      response.flushHeaders();
      await this.generation.run(
        request.auth,
        admission,
        request.requestId,
        signal,
        async (event) => {
          if (response.destroyed || signal.aborted)
            throw new Error('STREAM_CLOSED');
          if (!response.write(JSON.stringify(event) + '\n')) {
            const timer = setTimeout(abort, this.env.streamStallMs);
            try {
              await once(response, 'drain', { signal });
            } finally {
              clearTimeout(timer);
            }
          }
        },
      );
      if (!response.destroyed) response.end();
    } finally {
      request.off('aborted', abort);
      response.off('close', close);
    }
  }
}
