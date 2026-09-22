import 'reflect-metadata';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENVIRONMENT, readEnvironment } from '../../src/config/environment';
import { configureApp } from '../../src/configure-app';

@Controller('protected-probe')
class ProtectedProbeController {
  @Get()
  get() {
    return { shouldNeverBeReturned: true };
  }
}

let app: INestApplication;
let server: Server;
const environment = readEnvironment({
  DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused',
  NODE_ENV: 'test',
});

before(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProtectedProbeController],
  })
    .overrideProvider(ENVIRONMENT)
    .useValue(environment)
    .compile();
  app = module.createNestApplication();
  configureApp(app, environment);
  await app.init();
  server = app.getHttpServer() as Server;
});
after(async () => {
  await app?.close();
});

test('versioned public health works even when the database is unavailable', async () => {
  await request(server)
    .get('/api/v1/health')
    .expect(200)
    .expect({ status: 'ok', service: 'aevum-api' });
  await request(server).get('/health').expect(404);
});

test('protected routes reject all requests, including supplied identities and credentials', async () => {
  await request(server).get('/api/v1/protected-probe').expect(401);
  await request(server)
    .get('/api/v1/protected-probe?userId=forged')
    .set('Authorization', 'Bearer forged')
    .set('Cookie', 'session=forged')
    .set('X-User-Id', 'forged')
    .expect(401);
});

test('CORS advertises only the configured frontend origin', async () => {
  await request(server)
    .get('/api/v1/health')
    .set('Origin', environment.webOrigin)
    .expect('Access-Control-Allow-Origin', environment.webOrigin);
  const response = await request(server)
    .get('/api/v1/health')
    .set('Origin', 'https://untrusted.example');
  assert.notEqual(
    response.headers['access-control-allow-origin'],
    'https://untrusted.example',
  );
  await request(server)
    .options('/api/v1/health')
    .set('Origin', environment.webOrigin)
    .set('Access-Control-Request-Method', 'GET')
    .expect(204);
});

test('OpenAPI describes the versioned health route and transport response', async () => {
  const response = await request(server)
    .get('/api/v1/openapi.json')
    .expect(200);
  assert.ok(response.body.paths['/api/v1/health'].get.responses['200']);
  assert.deepEqual(
    response.body.components.schemas.HealthResponseDto.properties.status.enum,
    ['ok'],
  );
  await request(server).get('/api/v1/docs').expect(200);
  const paths = response.body.paths;
  for (const path of [
    '/auth/google',
    '/auth/google/callback',
    '/auth/csrf',
    '/auth/logout',
    '/auth/logout-all',
    '/users/me',
    '/conversations',
    '/conversations/{conversationId}',
    '/conversations/{conversationId}/messages',
    '/messages/{messageId}',
  ])
    assert.ok(paths[`/api/v1${path}`]);
  assert.deepEqual(paths['/api/v1/users/me'].patch.security, [
    { session: [], csrf: [] },
  ]);
  assert.ok(
    paths['/api/v1/conversations'].post.parameters.some(
      (p: { name: string; required: boolean }) =>
        p.name === 'Idempotency-Key' && p.required,
    ),
  );
  assert.ok(
    paths['/api/v1/conversations/{conversationId}'].delete.parameters.some(
      (p: { name: string; required: boolean }) =>
        p.name === 'X-Resource-Version' && p.required,
    ),
  );
  assert.ok(
    paths['/api/v1/users/me'].patch.responses['422'].content[
      'application/problem+json'
    ],
  );
  assert.equal(
    response.body.components.schemas.MessageResponse.properties.sequence.type,
    'string',
  );
});

test('development documentation is not mounted in production', async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENVIRONMENT)
    .useValue({ ...environment, nodeEnv: 'production' })
    .compile();
  const productionApp = module.createNestApplication();
  try {
    configureApp(productionApp, { ...environment, nodeEnv: 'production' });
    await productionApp.init();
    const productionServer = productionApp.getHttpServer() as Server;
    await request(productionServer).get('/api/v1/openapi.json').expect(404);
    await request(productionServer).get('/api/v1/docs').expect(404);
    await request(productionServer).get('/api/v1/health').expect(200);
  } finally {
    await productionApp.close();
  }
});
