import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

function resolveJwtSecret(envName: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const val = process.env[envName];
  if (val && val.trim().length > 0) return val;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`FATAL: ${envName} environment variable is required in production.`);
  }
  console.warn(`[JWT] ${envName} is not set — using ephemeral dev secret (tokens will invalidate on restart).`);
  return crypto.randomBytes(32).toString('hex');
}

const ACCESS_SECRET  = resolveJwtSecret('JWT_ACCESS_SECRET');
const REFRESH_SECRET = resolveJwtSecret('JWT_REFRESH_SECRET');
const ACCESS_EXPIRY       = (process.env.JWT_ACCESS_EXPIRY  || '30d') as string;
const ADMIN_ACCESS_EXPIRY = (process.env.JWT_ADMIN_ACCESS_EXPIRY || '7d') as string;
const REFRESH_EXPIRY      = (process.env.JWT_REFRESH_EXPIRY || '30d') as string;

export interface TokenPayload {
  userId: string;
  email: string;
  role: 'student' | 'faculty' | 'admin' | 'evaluator' | 'content_manager' | 'counselor';
  sessionId: string;
}

export function signAccessToken(payload: TokenPayload, expiresIn: string = ACCESS_EXPIRY): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn } as jwt.SignOptions);
}

export function signAdminAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: ADMIN_ACCESS_EXPIRY } as jwt.SignOptions);
}

export function signRefreshToken(payload: TokenPayload): string {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: REFRESH_EXPIRY } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, ACCESS_SECRET) as TokenPayload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  return jwt.verify(token, REFRESH_SECRET) as TokenPayload;
}

export function generateSessionId(): string {
  return uuidv4();
}

// Returns expiry date for refresh token (30 days from now)
export function refreshTokenExpiry(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d;
}
