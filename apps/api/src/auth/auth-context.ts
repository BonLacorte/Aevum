import type { Request } from 'express';

export interface AuthContext {
  userId: string;
  sessionId: string;
  tokenHash: string;
  csrfToken: string;
}
export interface AuthenticatedRequest extends Request {
  auth: AuthContext;
  requestId: string;
}
