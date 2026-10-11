import type { LoggerService } from '@nestjs/common';
const fields = new Set([
  'requestId',
  'method',
  'status',
  'durationMs',
  'code',
  'event',
  'model',
  'provider',
  'latencyMs',
]);
/** Ignore framework free text/errors: they can contain SQL, URLs or secrets. */
export class OperationalLogger implements LoggerService {
  private write(level: string, message: unknown) {
    const data: Record<string, unknown> = {};
    if (message && typeof message === 'object' && !(message instanceof Error)) {
      for (const [key, value] of Object.entries(message)) {
        if (
          fields.has(key) &&
          (typeof value === 'number' ||
            typeof value === 'boolean' ||
            (typeof value === 'string' &&
              /^[a-zA-Z0-9_.:-]{1,200}$/.test(value)))
        )
          data[key] = value;
      }
    }
    if (!Object.keys(data).length) {
      if (level !== 'error' && level !== 'warn') return;
      data.event = 'FRAMEWORK_DIAGNOSTIC_REDACTED';
    }
    process.stdout.write(
      JSON.stringify({ timestamp: new Date().toISOString(), level, ...data }) +
        '\n',
    );
  }
  log(message: unknown) {
    this.write('info', message);
  }
  error(message: unknown) {
    this.write('error', message);
  }
  warn(message: unknown) {
    this.write('warn', message);
  }
  debug() {}
  verbose() {}
  fatal(message: unknown) {
    this.write('error', message);
  }
}
