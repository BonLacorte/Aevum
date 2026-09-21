import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ENVIRONMENT, type Environment } from './config/environment';
import { configureApp } from './configure-app';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const environment = app.get<Environment>(ENVIRONMENT);
  configureApp(app, environment);
  await app.listen(environment.port, environment.host);
  Logger.log(
    `API listening at http://${environment.host}:${environment.port}/api/v1`,
    'Bootstrap',
  );
}

void bootstrap().catch(() => {
  // Do not include connection strings or environment contents in startup logs.
  Logger.error(
    'API startup failed. Check configuration and port availability.',
    'Bootstrap',
  );
  process.exitCode = 1;
});
