import { parseCookie, stringifySetCookie } from 'cookie';
import type { Request, Response } from 'express';
import type { Environment } from '../config/environment';

export function cookieName(
  environment: Environment,
  kind: 'session' | 'flow',
): string {
  return `${environment.publicApiUrl.startsWith('https:') ? '__Host-' : ''}aevum_${kind}`;
}
export function readCookie(
  request: Request,
  environment: Environment,
  kind: 'session' | 'flow',
): string | undefined {
  return parseCookie(request.headers.cookie ?? '')[
    cookieName(environment, kind)
  ];
}
export function writeCookie(
  response: Response,
  environment: Environment,
  kind: 'session' | 'flow',
  value: string,
  expires: Date,
): void {
  response.append(
    'Set-Cookie',
    stringifySetCookie({
      name: cookieName(environment, kind),
      value,
      expires,
      path: '/',
      httpOnly: true,
      secure: environment.publicApiUrl.startsWith('https:'),
      sameSite: 'lax',
    }),
  );
}
export function clearCookie(
  response: Response,
  environment: Environment,
  kind: 'session' | 'flow',
): void {
  writeCookie(response, environment, kind, '', new Date(0));
}
