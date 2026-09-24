import {
  readSecurityEnvironment,
  type SecurityEnvironment,
} from './security-environment';
import { readAIEnvironment, type AIEnvironment } from './ai-environment';

export interface Environment extends SecurityEnvironment, AIEnvironment {
  databaseUrl: string;
  host: string;
  port: number;
  webOrigin: string;
  nodeEnv: 'development' | 'test' | 'production';
}

export const ENVIRONMENT = Symbol('ENVIRONMENT');

export function readEnvironment(source: NodeJS.ProcessEnv): Environment {
  const databaseUrl = source.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required.');
  let parsedDatabase: URL;
  try {
    parsedDatabase = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a PostgreSQL URL.');
  }
  if (
    !['postgresql:', 'postgres:'].includes(parsedDatabase.protocol) ||
    !parsedDatabase.hostname ||
    parsedDatabase.pathname.length < 2
  ) {
    throw new Error(
      'DATABASE_URL must identify a PostgreSQL host and database.',
    );
  }

  const port = Number(source.API_PORT ?? '3001');
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('API_PORT must be an integer between 1 and 65535.');

  const webOrigin =
    source.WEB_ORIGIN ??
    source.WEB_ORIGINS?.split(',')[0]?.trim() ??
    'http://localhost:3000';
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(webOrigin);
  } catch {
    throw new Error('WEB_ORIGIN must be an HTTP(S) origin.');
  }
  if (
    !['http:', 'https:'].includes(parsedOrigin.protocol) ||
    parsedOrigin.origin !== webOrigin
  ) {
    throw new Error(
      'WEB_ORIGIN must be an exact HTTP(S) origin without a path.',
    );
  }

  const nodeEnv = source.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv))
    throw new Error('NODE_ENV must be development, test, or production.');
  const security = readSecurityEnvironment(source, nodeEnv === 'production');
  if (!security.webOrigins.includes(webOrigin))
    throw new Error('WEB_ORIGIN must be in WEB_ORIGINS.');
  return {
    ...security,
    ...readAIEnvironment(source),
    databaseUrl,
    host: source.API_HOST ?? 'localhost',
    port,
    webOrigin,
    nodeEnv: nodeEnv as Environment['nodeEnv'],
  };
}
