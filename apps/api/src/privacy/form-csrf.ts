import type { Request } from 'express';
import { Problem } from '../http/problem';
export const EXPORT_FORM = Symbol('EXPORT_FORM');
export function exportCsrf(request: Request): unknown {
  if (Object.keys(request.query).length)
    throw new Problem(
      422,
      'EXPORT_REQUEST_INVALID',
      'Export does not accept query parameters.',
    );
  if (request.is('application/x-www-form-urlencoded')) {
    const b = request.body;
    if (!b || Object.keys(b).length !== 1 || typeof b.csrfToken !== 'string')
      throw new Problem(
        422,
        'EXPORT_REQUEST_INVALID',
        'The export form must contain only one csrfToken field.',
      );
    return b.csrfToken;
  }
  if (!request.is('application/json'))
    throw new Problem(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Use JSON or an export form.',
    );
  if (
    !request.body ||
    Array.isArray(request.body) ||
    Object.keys(request.body).length
  )
    throw new Problem(
      422,
      'EXPORT_REQUEST_INVALID',
      'JSON export requires an empty object.',
    );
  return request.headers['x-csrf-token'];
}
