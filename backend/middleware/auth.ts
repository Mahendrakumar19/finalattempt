import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../services/jwt';

// Extend Request to carry user payload
export interface AuthRequest extends Request {
  user?: TokenPayload;
}

// Verify JWT access token from Authorization header or httpOnly cookie
export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : undefined;
  const cookieToken = req.cookies?.accessToken as string | undefined;
  const token = headerToken || cookieToken;

  if (!token) {
    res.status(401).json({ success: false, error: 'No token provided', code: 'AUTH_MISSING_TOKEN' });
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = payload;
    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      res.status(401).json({ success: false, error: 'Token expired', code: 'AUTH_TOKEN_EXPIRED' });
    } else {
      res.status(401).json({ success: false, error: 'Invalid token', code: 'AUTH_INVALID_TOKEN' });
    }
  }
}

// True when the request carries a valid login of someone on the team (any role except student).
// For public endpoints that show more to staff: an anonymous ?includeDrafts=true is simply ignored.
export function isStaffRequest(req: Request): boolean {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : undefined;
  const token = headerToken || (req.cookies?.accessToken as string | undefined);
  if (!token) return false;
  try {
    const role = (verifyAccessToken(token).role || '').toLowerCase();
    return role !== '' && role !== 'student';
  } catch {
    return false;
  }
}

// Optional auth — attaches user if token present (header or cookie) but does not block if missing
export function optionalAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : undefined;
  const token = headerToken || (req.cookies?.accessToken as string | undefined);
  if (token) {
    try {
      req.user = verifyAccessToken(token);
    } catch {
      // Silently ignore invalid token in optional auth
    }
  }
  next();
}
