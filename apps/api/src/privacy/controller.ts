import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  SetMetadata,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { once } from 'node:events';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { clearCookie } from '../auth/cookies';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { Problem } from '../http/problem';
import { PRIVACY_ENV, type PrivacyEnvironment } from './config';
import { ExportService } from './export.service';
import { PrivacyService } from './service';
import { EXPORT_FORM } from './form-csrf';

@ApiTags('Data & Privacy')
@Controller('privacy')
export class PrivacyController {
  constructor(
    @Inject(PrivacyService) private privacy: PrivacyService,
    @Inject(ExportService) private exporter: ExportService,
    @Inject(ENVIRONMENT) private env: Environment,
    @Inject(PRIVACY_ENV) private settings: PrivacyEnvironment,
  ) {}

  @Post('export')
  @SetMetadata(EXPORT_FORM, true)
  @ApiConsumes('application/json', 'application/x-www-form-urlencoded')
  @ApiProduces('application/x-ndjson')
  @ApiOkResponse({
    description:
      'aevum-export-v1; manifest first, completion last. Missing completion means incomplete. No server artifact.',
  })
  async export(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const close = () => {
      if (!res.writableFinished) abort();
    };
    req.on('aborted', abort);
    res.on('close', close);
    try {
      await this.exporter.stream(
        req.auth,
        controller.signal,
        async (type, data) => {
          if (controller.signal.aborted || res.destroyed)
            throw new Error('EXPORT_CLOSED');
          if (!res.headersSent) {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            res.status(200).set({
              'Content-Type': 'application/x-ndjson; charset=utf-8',
              'Content-Disposition': `attachment; filename="aevum-export-${stamp}.jsonl"`,
              'Cache-Control': 'no-store, no-transform',
              'X-Accel-Buffering': 'no',
            });
          }
          if (!res.write(JSON.stringify({ type, data }) + '\n')) {
            const timer = setTimeout(abort, this.settings.stallMs);
            try {
              await once(res, 'drain', { signal: controller.signal });
            } finally {
              clearTimeout(timer);
            }
          }
        },
      );
      res.end();
    } catch (error) {
      if (res.headersSent) res.destroy();
      else if (error instanceof Problem) throw error;
      else
        throw new Problem(
          503,
          'EXPORT_UNAVAILABLE',
          'Export could not be completed. Please try again.',
        );
    } finally {
      // Also releases a pending drain listener after exporter timeout/shutdown.
      abort();
      req.off('aborted', abort);
      res.off('close', close);
    }
  }

  @Post('reset-workspace')
  @HttpCode(204)
  @ApiNoContentResponse({
    description:
      'Committed reset; every session invalidated. No replay receipt.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['confirmation'],
      properties: {
        confirmation: { type: 'string', enum: ['DELETE ALL WORKSPACE DATA'] },
      },
    },
  })
  async reset(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ) {
    await this.privacy.erase(req.auth, false, body);
    this.clear(res);
  }
  @Post('delete-account')
  @HttpCode(204)
  @ApiNoContentResponse({
    description:
      'Committed account deletion; later fresh sign-in creates a new account. Google unaffected.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['confirmation', 'email'],
      properties: {
        confirmation: { type: 'string', enum: ['DELETE MY ACCOUNT'] },
        email: { type: 'string' },
      },
    },
  })
  async remove(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ) {
    await this.privacy.erase(req.auth, true, body);
    this.clear(res);
  }
  private clear(res: Response) {
    clearCookie(res, this.env, 'session');
    clearCookie(res, this.env, 'flow');
  }
}
