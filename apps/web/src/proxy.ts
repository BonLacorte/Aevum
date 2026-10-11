import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete('x-nonce');
  let policy: string | undefined;
  if (process.env.NODE_ENV === 'production') {
    const nonce = randomBytes(32).toString('base64');
    const api = new URL(process.env.NEXT_PUBLIC_API_BASE_URL!).origin;
    policy = [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
      `style-src 'self' 'nonce-${nonce}'`,
      "img-src 'self'",
      "font-src 'self'",
      `connect-src 'self' ${api}`,
      `form-action 'self' ${api}`,
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "worker-src 'none'",
      'upgrade-insecure-requests',
    ].join('; ');
    headers.set('x-nonce', nonce);
    headers.set('Content-Security-Policy', policy);
  }
  const response = NextResponse.next({ request: { headers } });
  if (policy) response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  );
  return response;
}
export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg|favicon.ico).*)'],
};
