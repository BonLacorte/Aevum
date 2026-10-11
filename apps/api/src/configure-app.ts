import { Logger, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from './http/problem';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Environment } from './config/environment';
import { addMemoryOpenApi } from './memory/openapi';
import { addGoalsProjectsOpenApi } from './goals-projects/openapi';
import { addPrivacyOpenApi } from './privacy/openapi';
import { LifecycleCoordinator } from './lifecycle/coordinator';
import { requestBounds } from './http/request-bounds';
import { unavailable } from './http/problem';

export function configureApp(
  app: INestApplication,
  environment: Environment,
): void {
  app.setGlobalPrefix('api/v1');
  const express = app.getHttpAdapter().getInstance();
  express.disable('x-powered-by');
  express.set('trust proxy', false);
  const lifecycle = app.get(LifecycleCoordinator);
  const logger = new Logger('HTTP');
  app.use(
    (
      req: Request & { requestId: string },
      res: Response,
      next: NextFunction,
    ) => {
      req.requestId = randomUUID();
      res.setHeader('X-Request-Id', req.requestId);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      );
      res.setHeader('Cache-Control', 'no-store');
      if (environment.nodeEnv === 'production')
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        );
      const started = performance.now();
      // Do not log URLs, queries, headers, bodies, tokens, or user content.
      let logged = false;
      const complete = () => {
        if (logged) return;
        logged = true;
        const privacy = {
          '/api/v1/privacy/export': 'PRIVACY_EXPORT',
          '/api/v1/privacy/reset-workspace': 'PRIVACY_RESET',
          '/api/v1/privacy/delete-account': 'PRIVACY_ACCOUNT_DELETE',
        }[req.path];
        logger.log({
          event:
            privacy ??
            (res.writableFinished ? 'HTTP_COMPLETED' : 'HTTP_ABORTED'),
          requestId: req.requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - started),
        });
      };
      res.once('finish', complete);
      res.once('close', complete);
      if (
        (lifecycle.shuttingDown ||
          (environment.nodeEnv === 'production' && !lifecycle.ready)) &&
        ![
          '/api/v1/health',
          '/api/v1/health/ready',
          '/api/v1/docs',
          '/api/v1/openapi.json',
        ].includes(req.path)
      )
        next(unavailable());
      else next();
    },
  );
  app.use(requestBounds);
  (app as NestExpressApplication).useBodyParser('json', {
    limit: '1mb',
    inflate: false,
  });
  (app as NestExpressApplication).useBodyParser('urlencoded', {
    extended: false,
    limit: '2kb',
    parameterLimit: 10,
    inflate: false,
  });
  app.useGlobalFilters(new ProblemFilter(environment));
  app.enableCors({
    origin: environment.webOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'X-CSRF-Token',
      'X-Resource-Version',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id'],
  });

  // Swagger is local development tooling, not an authenticated domain endpoint.
  if (environment.nodeEnv !== 'production') {
    const configuration = new DocumentBuilder()
      .setTitle('Aevum API')
      .setDescription(
        'Aevum identity, conversations, Journal, Memories, Goals, Projects, Search, Today, Timeline, privacy and NDJSON generation with stored Sources. Mutations require an allowed Origin and session-bound CSRF header (the export-only form alternative is documented separately). Health reports liveness; health/ready reports local persistence readiness without external provider probes.',
      )
      .setVersion('1.0.0')
      .addCookieAuth(
        environment.publicApiUrl.startsWith('https:')
          ? '__Host-aevum_session'
          : 'aevum_session',
        { type: 'apiKey', in: 'cookie' },
        'session',
      )
      .addApiKey({ type: 'apiKey', in: 'header', name: 'X-CSRF-Token' }, 'csrf')
      .build();
    const document = SwaggerModule.createDocument(app, configuration);
    addMemoryOpenApi(document);
    addJournalOpenApi(document);
    addGoalsProjectsOpenApi(document);
    document.components ??= {};
    document.components.schemas ??= {};
    document.components.schemas.Problem = {
      type: 'object',
      required: ['type', 'title', 'status', 'detail', 'code', 'requestId'],
      properties: {
        type: { type: 'string' },
        title: { type: 'string' },
        status: { type: 'integer' },
        detail: { type: 'string' },
        code: { type: 'string' },
        requestId: { type: 'string', format: 'uuid' },
        errors: {
          type: 'object',
          additionalProperties: { type: 'array', items: { type: 'string' } },
        },
      },
    };
    for (const [path, item] of Object.entries(document.paths)) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
        const operation = item?.[method];
        if (!operation) continue;
        const publicRoute =
          path.endsWith('/health') ||
          path.endsWith('/health/ready') ||
          path.endsWith('/auth/google') ||
          path.endsWith('/auth/google/callback');
        if (!publicRoute)
          operation.security =
            method === 'get' ? [{ session: [] }] : [{ session: [], csrf: [] }];
        for (const status of [
          '400',
          '401',
          '403',
          '404',
          '409',
          '422',
          '429',
          '503',
        ])
          operation.responses[status] ??= {
            description: 'Aevum Problem Details',
            content: {
              'application/problem+json': {
                schema: { $ref: '#/components/schemas/Problem' },
              },
            },
          };
      }
    }
    addPrivacyOpenApi(document);
    SwaggerModule.setup('api/v1/docs', app, document, {
      jsonDocumentUrl: 'api/v1/openapi.json',
    });
  }
}
import { addJournalOpenApi } from './journal/openapi';
