import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ENVIRONMENT, type Environment } from './config/environment';
import { configureApp } from './configure-app';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { LifecycleCoordinator } from './lifecycle/coordinator';
import { OperationalLogger } from './http/operational-logger';
import { HTTP_BOUNDS } from './http/request-bounds';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: new OperationalLogger(),
    abortOnError: false,
  });
  const environment = app.get<Environment>(ENVIRONMENT);
  configureApp(app, environment);
  const server = app.getHttpServer() as Server;
  // Node's maxHeaderSize covers the entire parsed header/request-line envelope,
  // not each field. Application checks separately bound URL and field bytes.
  Object.defineProperty(server, 'maxHeaderSize', {
    value: HTTP_BOUNDS.envelopeBytes,
    writable: true,
  });
  server.maxHeadersCount = HTTP_BOUNDS.headers + 1;
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.keepAliveTimeout = 5000;
  // Node 24 reads this property when listen() starts connection tracking;
  // the pinned @types/node exposes it as a constructor option only.
  Object.defineProperty(server, 'connectionsCheckingInterval', { value: 1000 });
  server.on('clientError', (_error, socket) => {
    if (!socket.writable) return;
    const requestId = randomUUID();
    const body = JSON.stringify({
      type: 'about:blank',
      status: 400,
      title: 'Bad request',
      detail: 'Malformed request syntax.',
      code: 'MALFORMED_REQUEST',
      requestId,
    });
    socket.end(
      `HTTP/1.1 400 Bad Request\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Type: application/problem+json\r\nX-Content-Type-Options: nosniff\r\nX-Request-Id: ${requestId}\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
    );
  });
  await app.listen(environment.port, environment.host);
  Logger.log({ event: 'API_STARTED' });
  let shutdown: Promise<void> | undefined;
  const stop = () => {
    shutdown ??= (async () => {
      const lifecycle = app.get(LifecycleCoordinator);
      const workers = lifecycle.beginShutdown();
      Logger.log({ event: 'SHUTDOWN_STARTED' });
      const deadline = setTimeout(() => {
        server.closeAllConnections();
        Logger.error({ event: 'SHUTDOWN_DEADLINE_EXCEEDED' });
        process.exit(1);
      }, environment.shutdownMs);
      try {
        await Promise.all([
          workers,
          new Promise<void>((resolve, reject) =>
            server.close((error) => (error ? reject(error) : resolve())),
          ),
        ]);
        await app.close();
        Logger.log({ event: 'SHUTDOWN_COMPLETED' });
        clearTimeout(deadline);
      } catch {
        server.closeAllConnections();
        Logger.error({ event: 'SHUTDOWN_FAILED' });
        process.exit(1);
      }
    })().catch(() => {
      Logger.error({ event: 'SHUTDOWN_FAILED' });
      process.exitCode = 1;
    });
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

void bootstrap().catch(() => {
  // Do not include connection strings or environment contents in startup logs.
  new OperationalLogger().error({ event: 'API_STARTUP_FAILED' });
  process.exit(1);
});
