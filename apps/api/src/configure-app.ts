import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Environment } from './config/environment';

export function configureApp(
  app: INestApplication,
  environment: Environment,
): void {
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: environment.webOrigin,
    methods: ['GET', 'HEAD', 'OPTIONS'],
  });
  app.enableShutdownHooks();

  // Swagger is local development tooling, not an authenticated domain endpoint.
  if (environment.nodeEnv !== 'production') {
    const configuration = new DocumentBuilder()
      .setTitle('Aevum API')
      .setDescription('Phase 0 foundation. Health reports API liveness only.')
      .setVersion('0.0.0')
      .build();
    const document = SwaggerModule.createDocument(app, configuration);
    SwaggerModule.setup('api/v1/docs', app, document, {
      jsonDocumentUrl: 'api/v1/openapi.json',
    });
  }
}
