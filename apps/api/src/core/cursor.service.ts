import { Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { equalToken, purposeKey } from '../http/crypto';
import { Problem } from '../http/problem';
import type { PageQuery } from './contracts';

@Injectable()
export class CursorService {
  constructor(@Inject(ENVIRONMENT) private readonly env: Environment) {}
  limit(query: PageQuery): number {
    const limit =
      query.limit === undefined
        ? this.env.defaultPageSize
        : Number(query.limit);
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > this.env.maxPageSize
    )
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        `Page size must be between 1 and ${this.env.maxPageSize}.`,
      );
    return limit;
  }
  private signature(body: string): string {
    return createHmac('sha256', purposeKey(this.env.authSecret, 'pagination'))
      .update(body)
      .digest('base64url');
  }
  encode(scope: string, position: string[]): string {
    const body = Buffer.from(JSON.stringify({ scope, position })).toString(
      'base64url',
    );
    return `${body}.${this.signature(body)}`;
  }
  decode(cursor: string | undefined, scope: string): string[] | undefined {
    if (!cursor) return undefined;
    try {
      const [body, signature, extra] = cursor.split('.');
      if (
        !body ||
        !signature ||
        extra !== undefined ||
        !equalToken(signature, this.signature(body))
      )
        throw new Error();
      const parsed: unknown = JSON.parse(
        Buffer.from(body, 'base64url').toString(),
      );
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('scope' in parsed) ||
        parsed.scope !== scope ||
        !('position' in parsed) ||
        !Array.isArray(parsed.position) ||
        !parsed.position.every((v: unknown) => typeof v === 'string')
      )
        throw new Error();
      return parsed.position as string[];
    } catch {
      throw new Problem(
        422,
        'INVALID_CURSOR',
        'The cursor is invalid for this collection.',
      );
    }
  }
}
