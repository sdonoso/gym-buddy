import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

const SECRET = () => process.env.JWT_SECRET ?? 'dev-secret-change-me';

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(user, SECRET(), { expiresIn: '30d' });
}

export function verifyToken(token: string): AuthUser | null {
  try {
    const { id, username, displayName } = jwt.verify(token, SECRET()) as AuthUser;
    return { id, username, displayName };
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const user = token ? verifyToken(token) : null;
  if (!user) return res.status(401).json({ error: 'Not authenticated', code: 'not_authenticated' });
  req.user = user;
  next();
}

/**
 * Throwable HTTP error, handled by the app error middleware.
 * `code` is a stable key the app uses to show the message in the user's language.
 */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'error',
  ) {
    super(message);
  }
}
