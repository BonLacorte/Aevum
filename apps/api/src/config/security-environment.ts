export interface SecurityEnvironment {
  publicApiUrl: string;
  webOrigins: string[];
  authSecret?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  sessionIdleSeconds: number;
  sessionAbsoluteSeconds: number;
  oauthFlowSeconds: number;
  idempotencySeconds: number;
  defaultPageSize: number;
  maxPageSize: number;
}

export function readSecurityEnvironment(
  source: NodeJS.ProcessEnv,
  production: boolean,
): SecurityEnvironment {
  if (production) {
    for (const name of [
      'PUBLIC_API_URL',
      'WEB_ORIGIN',
      'WEB_ORIGINS',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
    ]) {
      if (!source[name]?.trim())
        throw new Error(`${name} is required in production.`);
    }
  }
  const positive = (key: string, fallback: number) => {
    const value = source[key] === undefined ? fallback : Number(source[key]);
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new Error(`${key} must be a positive integer.`);
    return value;
  };
  const origin = (value: string) => {
    try {
      const parsed = new URL(value);
      if (
        parsed.origin !== value ||
        !['http:', 'https:'].includes(parsed.protocol)
      )
        throw new Error();
      if (production && parsed.protocol !== 'https:') throw new Error();
      if (
        parsed.protocol === 'http:' &&
        !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
      )
        throw new Error();
      return value;
    } catch {
      throw new Error(
        'Public API and web origins must be exact origins; production requires HTTPS.',
      );
    }
  };
  const publicApiUrl = origin(source.PUBLIC_API_URL ?? 'http://localhost:3001');
  const webOrigins = (
    source.WEB_ORIGINS ??
    source.WEB_ORIGIN ??
    'http://localhost:3000'
  )
    .split(',')
    .map((value) => origin(value.trim()));
  const authSecret = source.AUTH_SECRET || undefined;
  if (authSecret && !/^[a-f0-9]{64}$/i.test(authSecret))
    throw new Error(
      'AUTH_SECRET must be 32 random bytes encoded as 64 hexadecimal characters.',
    );
  if (production && !authSecret)
    throw new Error('AUTH_SECRET is required in production.');
  if (production && authSecret && /^(.)\1+$/.test(authSecret))
    throw new Error('AUTH_SECRET must not be a placeholder.');
  const result = {
    publicApiUrl,
    webOrigins,
    authSecret,
    googleClientId: source.GOOGLE_CLIENT_ID || undefined,
    googleClientSecret: source.GOOGLE_CLIENT_SECRET || undefined,
    sessionIdleSeconds: positive('SESSION_IDLE_SECONDS', 604800),
    sessionAbsoluteSeconds: positive('SESSION_ABSOLUTE_SECONDS', 2592000),
    oauthFlowSeconds: positive('OAUTH_FLOW_SECONDS', 600),
    idempotencySeconds: positive('IDEMPOTENCY_SECONDS', 86400),
    defaultPageSize: positive('DEFAULT_PAGE_SIZE', 20),
    maxPageSize: positive('MAX_PAGE_SIZE', 100),
  };
  if (result.defaultPageSize > result.maxPageSize)
    throw new Error('DEFAULT_PAGE_SIZE must not exceed MAX_PAGE_SIZE.');
  if (result.maxPageSize > 100)
    throw new Error('MAX_PAGE_SIZE must not exceed 100.');
  for (const seconds of [
    result.sessionIdleSeconds,
    result.sessionAbsoluteSeconds,
    result.oauthFlowSeconds,
    result.idempotencySeconds,
  ]) {
    if (!Number.isFinite(new Date(Date.now() + seconds * 1000).getTime()))
      throw new Error('Configured expiry is outside the supported date range.');
  }
  if (result.sessionIdleSeconds > result.sessionAbsoluteSeconds)
    throw new Error(
      'Session sliding expiry must not exceed absolute lifetime.',
    );
  return result;
}
