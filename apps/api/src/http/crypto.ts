import {
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { unavailable } from './problem';

export const token = () => randomBytes(32).toString('base64url');
export const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export const csrfFor = (sessionToken: string) =>
  createHmac('sha256', sessionToken)
    .update('aevum:csrf:v1')
    .digest('base64url');
export function equalToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function purposeKey(
  secret: string | undefined,
  purpose: string,
): Uint8Array {
  if (!secret) throw unavailable();
  return new Uint8Array(
    hkdfSync(
      'sha256',
      Buffer.from(secret, 'hex'),
      Buffer.from('aevum:v1'),
      Buffer.from(purpose),
      32,
    ),
  );
}
