import type { Request, Response, NextFunction } from 'express';
import { Problem } from './problem';
export const HTTP_BOUNDS = {
  envelopeBytes: 65536,
  urlBytes: 32768,
  headerBytes: 16384,
  headers: 100,
  cookieBytes: 8192,
} as const;
export function requestBounds(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const fields = req.rawHeaders;
  const headerBytes = fields.reduce(
    (n, value) => n + Buffer.byteLength(value) + 2,
    0,
  );
  if (
    Buffer.byteLength(req.originalUrl) > HTTP_BOUNDS.urlBytes ||
    headerBytes > HTTP_BOUNDS.headerBytes ||
    fields.length / 2 > HTTP_BOUNDS.headers ||
    Buffer.byteLength(req.headers.cookie ?? '') > HTTP_BOUNDS.cookieBytes
  ) {
    next(
      new Problem(
        413,
        'REQUEST_TOO_LARGE',
        'The request exceeds the allowed transport size.',
      ),
    );
    return;
  }
  if (
    req.headers['content-encoding'] &&
    req.headers['content-encoding'] !== 'identity'
  ) {
    next(
      new Problem(
        415,
        'UNSUPPORTED_ENCODING',
        'Compressed request bodies are not supported.',
      ),
    );
    return;
  }
  const type = req.headers['content-type']?.split(';')[0]?.trim();
  if (
    type &&
    !['application/json', 'application/x-www-form-urlencoded'].includes(type) &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)
  ) {
    next(
      new Problem(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Use the documented request content type.',
      ),
    );
    return;
  }
  next();
}
