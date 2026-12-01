import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireAdmin } from '../middleware/role';
import {
  signAccessToken,
  signAdminAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  generateSessionId,
  refreshTokenExpiry
} from '../services/jwt';
import { generateOTP, hashOTP, verifyOTPHash, otpExpiry, MAX_OTP_ATTEMPTS } from '../services/otp';
import { sendOTPEmail } from '../services/email';
import { authDB } from '../db';

const router = Router();

// ─────────────────────────── Rate Limiters ──────────────────────────────────

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { success: false, error: 'Too many attempts. Please wait 15 minutes.', code: 'RATE_LIMIT' },
  standardHeaders: true,
  legacyHeaders: false,
});

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 3,
  message: { success: false, error: 'Too many OTP requests. Please wait 10 minutes.', code: 'RATE_LIMIT' },
});

// ─────────────────────────── Validation Schemas ──────────────────────────────

const RegisterSchema = z.object({
  fullName:   z.string().min(2, 'Name too short').max(100),
  email:      z.string().email('Invalid email address'),
  mobile:     z.string().regex(/^[6-9]\d{9}$/, 'Invalid Indian mobile number'),
  password:   z.string().min(8, 'Password must be at least 8 characters'),
  targetExam: z.string().optional()
});

const LoginSchema = z.object({
  email:    z.string().email(),
  password: z.string().min(1)
});

const OTPRequestSchema = z.object({
  identifier: z.string().min(1),             // email or mobile
  type:       z.enum(['email', 'mobile']),
  purpose:    z.enum(['login', 'register', 'reset', 'verify'])
});

const OTPVerifySchema = z.object({
  identifier: z.string().min(1),
  type:       z.enum(['email', 'mobile']),
  otp:        z.string().length(6),
  purpose:    z.enum(['login', 'register', 'reset', 'verify'])
});

const ResetPasswordSchema = z.object({
  email:       z.string().email(),
  otp:         z.string().length(6),
  newPassword: z.string().min(8)
});

// ─────────────────────────── Helpers ─────────────────────────────────────────

function cookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days in ms
  };
}

function clearAuthCookies(res: Response) {
  const opts = { path: '/' };
  res.clearCookie('refreshToken', opts);
  res.clearCookie('accessToken', opts);
}



async function issueTokens(res: Response, user: { id: string; email: string; role: string }) {
  // Enforce Single Concurrent Device Session if enabled in CMS
  try {
    const { db } = await import('../db');
    const siteSettings = await db.getSettings();
    if (siteSettings?.featureFlags?.singleDeviceSession === true) {
      await authDB.deleteAllUserSessions(user.id);
    }
  } catch (_) {}

  const sessionId = generateSessionId();
  const payload = {
    userId:    user.id,
    email:     user.email,
    role:      user.role as 'student' | 'faculty' | 'admin',
    sessionId
  };

  const accessToken  = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  // Persist session in DB
  await authDB.createSession(user.id, sessionId, refreshToken, refreshTokenExpiry());

  // Set refresh and access tokens in HTTP-only cookies
  res.cookie('refreshToken', refreshToken, cookieOptions());
  res.cookie('accessToken', accessToken, cookieOptions());

  return { accessToken, sessionId };
}

// ─────────────────────────── POST /api/auth/register ─────────────────────────

router.post('/register', authLimiter, async (req: Request, res: Response) => {
  try {
    const { db } = await import('../db');
    const siteSettings = await db.getSettings();
    if (siteSettings?.featureFlags?.allowRegistration === false) {
      res.status(403).json({ success: false, error: 'Public student registration is currently disabled by Administrator.', code: 'REGISTRATION_DISABLED' });
      return;
    }
  } catch (_) {}

  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { fullName, email, mobile, password, targetExam } = parsed.data;

  try {
    // Check if email already taken
    const existing = await authDB.findUserByEmail(email);
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
      return;
    }

    // Check if mobile already taken
    const existingMobile = await authDB.findUserByMobile(mobile);
    if (existingMobile) {
      res.status(409).json({ success: false, error: 'An account with this mobile number already exists.', code: 'MOBILE_TAKEN' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const userId = uuidv4();

    const user = await authDB.createUser({
      id: userId,
      fullName,
      email,
      mobile,
      passwordHash,
      role: 'student',
      targetExam: targetExam || '',
      isEmailVerified: false,
      isActive: true
    });

    // Send OTP for email verification
    const otp = generateOTP();
    const otpHash = await hashOTP(otp);
    await authDB.createOTP(email, 'email', otpHash, 'verify', otpExpiry());

    // Send real email via Zoho SMTP
    try {
      await sendOTPEmail(email, otp, 'register', fullName);
    } catch (mailErr: any) {
      console.warn('[OTP] Registration email delivery failed:', mailErr?.message || mailErr);
    }

    const { accessToken } = await issueTokens(res, user);

    res.status(201).json({
      success: true,
      data: {
        accessToken,
        user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: false }
      },
      message: 'Account created. Please verify your email.'
    });
  } catch (err: any) {
    console.error('[Auth] Register error:', err);
    res.status(500).json({ success: false, error: 'Registration failed. Please try again.' });
  }
});

// ─────────────────────────── POST /api/auth/login ────────────────────────────

router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: 'Invalid email or password format.' });
    return;
  }

  const { email, password } = parsed.data;

  try {
    const user = await authDB.findUserByEmail(email);
    if (!user || !user.passwordHash) {
      // Generic message — don't reveal which field is wrong
      res.status(401).json({ success: false, error: 'Invalid email or password.', code: 'AUTH_001' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ success: false, error: 'Account is suspended. Contact support.', code: 'AUTH_SUSPENDED' });
      return;
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatch) {
      res.status(401).json({ success: false, error: 'Invalid email or password.', code: 'AUTH_001' });
      return;
    }

    // Update last login timestamp
    await authDB.updateLastLogin(user.id);

    const { accessToken } = await issueTokens(res, user);

    res.json({
      success: true,
      data: {
        accessToken,
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          isEmailVerified: user.isEmailVerified,
          avatarUrl: user.avatarUrl,
          targetExam: user.targetExam
        }
      }
    });
  } catch (err: any) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ success: false, error: 'Login failed. Please try again.' });
  }
});

// ─────────────────────────── POST /api/auth/send-otp ─────────────────────────

router.post('/send-otp', otpLimiter, async (req: Request, res: Response) => {
  const parsed = OTPRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { identifier, type, purpose } = parsed.data;

  try {
    if (purpose === 'register') {
      if (type === 'email') {
        const existing = await authDB.findUserByEmail(identifier);
        if (existing) {
          res.status(409).json({ success: false, error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
          return;
        }
      } else {
        const existing = await authDB.findUserByMobile(identifier);
        if (existing) {
          res.status(409).json({ success: false, error: 'An account with this mobile number already exists.', code: 'MOBILE_TAKEN' });
          return;
        }
      }
    }

    const otp     = generateOTP();
    const otpHash = await hashOTP(otp);
    await authDB.createOTP(identifier, type, otpHash, purpose, otpExpiry());

    // Send real OTP email via Zoho SMTP (email type only; SMS can be added later)
    if (type === 'email') {
      try {
        await sendOTPEmail(identifier, otp, purpose as any);
      } catch (mailErr: any) {
        console.warn(`[OTP] Email delivery failed for purpose ${purpose}:`, mailErr?.message || mailErr);
      }
    } else {
      // SMS fallback: log to console until MSG91 is wired up
      console.log(`[OTP] ${purpose} OTP for ${identifier} (SMS): ${otp}`);
    }

    res.json({ success: true, message: `OTP sent to your ${type}.` });
  } catch (err: any) {
    console.error('[Auth] Send OTP error:', err);
    res.status(500).json({ success: false, error: 'Failed to send OTP.' });
  }
});

// ─────────────────────────── POST /api/auth/verify-otp ───────────────────────

router.post('/verify-otp', authLimiter, async (req: Request, res: Response) => {
  const parsed = OTPVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { identifier, type, otp, purpose } = parsed.data;

  try {
    const record = await authDB.getLatestOTP(identifier, type, purpose);

    if (!record) {
      res.status(400).json({ success: false, error: 'No OTP found. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (record.usedAt) {
      res.status(400).json({ success: false, error: 'OTP already used. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (new Date() > new Date(record.expiresAt)) {
      res.status(400).json({ success: false, error: 'OTP expired. Please request a new one.', code: 'AUTH_003' });
      return;
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      res.status(429).json({ success: false, error: 'Too many failed OTP attempts. Request a new OTP.', code: 'AUTH_002' });
      return;
    }

    const valid = await verifyOTPHash(otp, record.otpHash);

    if (!valid) {
      await authDB.incrementOTPAttempts(record.id);
      res.status(400).json({ success: false, error: 'Invalid OTP. Please try again.', code: 'AUTH_004' });
      return;
    }

    // Mark OTP as used
    await authDB.markOTPUsed(record.id);

    // If purpose is 'verify' (email/mobile verification), update user flag
    if (purpose === 'verify' && type === 'email') {
      const user = await authDB.findUserByEmail(identifier);
      if (user) {
        await authDB.verifyUserEmail(user.id);
        const { accessToken } = await issueTokens(res, user);
        res.json({
          success: true,
          data: {
            accessToken,
            user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: true }
          },
          message: 'Email verified successfully.'
        });
        return;
      }
    }

    // If purpose is 'login' (OTP login flow)
    if (purpose === 'login') {
      const user = type === 'email'
        ? await authDB.findUserByEmail(identifier)
        : await authDB.findUserByMobile(identifier);

      if (!user) {
        res.status(404).json({ success: false, error: 'Account not found.', code: 'AUTH_001' });
        return;
      }

      const { accessToken } = await issueTokens(res, user);
      res.json({
        success: true,
        data: {
          accessToken,
          user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: user.isEmailVerified }
        }
      });
      return;
    }

    res.json({ success: true, message: 'OTP verified successfully.' });
  } catch (err: any) {
    console.error('[Auth] Verify OTP error:', err);
    res.status(500).json({ success: false, error: 'OTP verification failed.' });
  }
});

// ─────────────────────────── POST /api/auth/refresh ──────────────────────────

router.post('/refresh', async (req: Request, res: Response) => {
  const token = req.cookies?.refreshToken;

  if (!token) {
    res.status(401).json({ success: false, error: 'No refresh token.', code: 'AUTH_MISSING_TOKEN' });
    return;
  }

  try {
    const payload = verifyRefreshToken(token);

    // Built-in admin accounts don't have a row in users/user_sessions
    if ((payload.userId === 'admin-super' || payload.userId === 'admin-master') && payload.role === 'admin') {
      const newSessionId = generateSessionId();
      const adminPayload = {
        userId: payload.userId,
        email: payload.email,
        role: 'admin' as const,
        sessionId: newSessionId
      };
      const accessToken = signAdminAccessToken(adminPayload);
      const refreshToken = signRefreshToken(adminPayload);
      res.cookie('refreshToken', refreshToken, cookieOptions());
      res.cookie('accessToken', accessToken, cookieOptions());
      res.json({
        success: true,
        data: {
          accessToken,
          user: {
            id: payload.userId,
            fullName: payload.userId === 'admin-super' ? 'Super Admin' : 'Administrator',
            email: payload.email,
            role: 'admin',
            isEmailVerified: true
          }
        }
      });
      return;
    }

    // Verify session exists and is not revoked
    const session = await authDB.findSession(payload.userId, payload.sessionId);
    if (!session) {
      clearAuthCookies(res);
      res.status(401).json({ success: false, error: 'Session expired. Please login again.', code: 'AUTH_SESSION_EXPIRED' });
      return;
    }

    const user = await authDB.findUserById(payload.userId);
    if (!user || !user.isActive) {
      clearAuthCookies(res);
      res.status(401).json({ success: false, error: 'Account not found or suspended.', code: 'AUTH_001' });
      return;
    }

    // Rotate: delete old session, issue new tokens
    await authDB.deleteSession(payload.sessionId);
    const { accessToken } = await issueTokens(res, user);

    res.json({
      success: true,
      data: { accessToken, user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, isEmailVerified: user.isEmailVerified, avatarUrl: user.avatarUrl } }
    });
  } catch (err) {
    clearAuthCookies(res);
    res.status(401).json({ success: false, error: 'Invalid or expired refresh token.', code: 'AUTH_INVALID_TOKEN' });
  }
});

// ─────────────────────────── POST /api/auth/admin-login ──────────────────────

router.post('/admin-login', authLimiter, async (req: Request, res: Response) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ success: false, error: 'Email and password are required.' });
      return;
    }

    const superEmail = (process.env.SUPERADMIN_EMAIL || 'superadmin@finalattempt.com').toLowerCase();
    const superPass = process.env.SUPERADMIN_PASSWORD || 'SuperAdminSecret#2026';
    const adminEmail = (process.env.ADMIN_EMAIL || 'admin@finalattempt.com').toLowerCase();
    const adminPass = process.env.ADMIN_PASSWORD || 'Password123';

    let matchedAdmin: { id: string; email: string; fullName: string; role: string; isSuperAdmin: boolean } | null = null;

    if (email === superEmail && password === superPass) {
      matchedAdmin = { id: 'admin-super', email, fullName: 'Super Admin', role: 'admin', isSuperAdmin: true };
    } else if (email === adminEmail && password === adminPass) {
      matchedAdmin = { id: 'admin-master', email, fullName: 'Administrator', role: 'admin', isSuperAdmin: false };
    } else {
      const dbUser = await authDB.findUserByEmail(email);
      if (dbUser && dbUser.isActive && ['admin', 'evaluator', 'content_manager', 'counselor'].includes(dbUser.role)) {
        const valid = await bcrypt.compare(password, dbUser.passwordHash);
        if (valid) {
          matchedAdmin = { id: dbUser.id, email: dbUser.email, fullName: dbUser.fullName, role: dbUser.role, isSuperAdmin: false };
        }
      }
    }

    if (!matchedAdmin) {
      res.status(401).json({ success: false, error: 'Invalid administrator credentials.' });
      return;
    }

    const sessionId = generateSessionId();
    const payload = {
      userId: matchedAdmin.id,
      email: matchedAdmin.email,
      role: matchedAdmin.role as 'admin',
      sessionId
    };
    const accessToken = signAdminAccessToken(payload);
    const refreshToken = signRefreshToken(payload);

    // Persist session only for DB-backed admin users (built-in admin-super / admin-master have no users row)
    if (matchedAdmin.id !== 'admin-super' && matchedAdmin.id !== 'admin-master') {
      try {
        await authDB.createSession(matchedAdmin.id, sessionId, refreshToken, refreshTokenExpiry());
      } catch (_) {}
    }

    res.cookie('refreshToken', refreshToken, cookieOptions());
    res.cookie('accessToken', accessToken, cookieOptions());

    res.json({
      success: true,
      data: {
        accessToken,
        isSuperAdmin: matchedAdmin.isSuperAdmin,
        user: {
          id: matchedAdmin.id,
          email: matchedAdmin.email,
          fullName: matchedAdmin.fullName,
          role: matchedAdmin.role
        }
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Admin login failed.' });
  }
});

// ─────────────────────────── POST /api/auth/logout ───────────────────────────

router.post('/logout', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.sessionId) {
      await authDB.deleteSession(req.user.sessionId);
    }
    clearAuthCookies(res);
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    clearAuthCookies(res);
    res.json({ success: true, message: 'Logged out.' });
  }
});

// ─────────────────────────── GET /api/auth/me ────────────────────────────────

router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await authDB.findUserById(req.user!.userId);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found.' });
      return;
    }

    res.json({
      success: true,
      data: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        avatarUrl: user.avatarUrl,
        isEmailVerified: user.isEmailVerified,
        targetExam: user.targetExam,
        createdAt: user.createdAt
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch profile.' });
  }
});

// ─────────────────────────── PUT /api/auth/profile ───────────────────────────

router.put('/profile', authenticate, async (req: AuthRequest, res: Response) => {
  const { fullName, email, mobile, state, district, targetExam, avatarUrl } = req.body;
  if (!fullName) {
    res.status(400).json({ success: false, error: 'Full name is required.' });
    return;
  }

  try {
    await authDB.updateProfile(req.user!.userId, { fullName, email, mobile, state, district, targetExam, avatarUrl });
    res.json({ success: true, message: 'Profile updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to update profile.' });
  }
});

// ─────────────────────────── POST /api/auth/forgot-password ──────────────────

router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email) {
    res.status(400).json({ success: false, error: 'Email is required.' });
    return;
  }

  try {
    const user = await authDB.findUserByEmail(email);
    // Always return success to prevent email enumeration
    if (user) {
      const otp = generateOTP();
      const otpHash = await hashOTP(otp);
      await authDB.createOTP(email, 'email', otpHash, 'reset', otpExpiry());
      // Send real reset OTP email via Zoho SMTP
      try {
        await sendOTPEmail(email, otp, 'reset', user.fullName);
      } catch (mailErr: any) {
        console.warn('[OTP] Reset email delivery failed:', mailErr?.message || mailErr);
      }
    }

    res.json({ success: true, message: 'If that email exists, a reset OTP has been sent.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Request failed.' });
  }
});

// ─────────────────────────── POST /api/auth/reset-password ───────────────────

router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  const parsed = ResetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: parsed.error.issues[0].message });
    return;
  }

  const { email, otp, newPassword } = parsed.data;

  try {
    const record = await authDB.getLatestOTP(email, 'email', 'reset');
    if (!record || record.usedAt || new Date() > new Date(record.expiresAt)) {
      res.status(400).json({ success: false, error: 'OTP invalid or expired.', code: 'AUTH_003' });
      return;
    }

    const valid = await verifyOTPHash(otp, record.otpHash);
    if (!valid) {
      await authDB.incrementOTPAttempts(record.id);
      res.status(400).json({ success: false, error: 'Invalid OTP.', code: 'AUTH_004' });
      return;
    }

    await authDB.markOTPUsed(record.id);

    const user = await authDB.findUserByEmail(email);
    if (!user) {
      res.status(404).json({ success: false, error: 'Account not found.' });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await authDB.updatePassword(user.id, passwordHash);
    // Invalidate all existing sessions for security
    await authDB.deleteAllUserSessions(user.id);

    res.json({ success: true, message: 'Password reset successfully. Please login.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Password reset failed.' });
  }
});

// ─── ADMIN: Get All Users with Enrollment & Payment Info ─────────────────────
router.get('/users', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const list = await authDB.getUsersWithEnrollments();
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── ADMIN: Toggle User Active/Suspended ─────────────────────────────────────
router.put('/users/:id/status', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { isActive } = req.body;
  try {
    const ok = await authDB.updateUserActiveStatus(id, isActive);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── SUPER ADMIN: Update User Role ───────────────────────────────────────────
router.put('/users/:id/role', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { role } = req.body;
  const ALLOWED_ROLES = ['student', 'faculty', 'admin', 'evaluator', 'content_manager', 'counselor'];
  if (!ALLOWED_ROLES.includes(role)) {
    res.status(400).json({ success: false, error: 'Invalid role' });
    return;
  }
  try {
    const user = await authDB.findUserById(id);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }
    await authDB.updateProfile(id, { role });
    res.json({ success: true, message: `Role updated to ${role}` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── SUPER ADMIN: Update User Full Profile Info ─────────────────────────────
router.put('/users/:id/profile', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { fullName, email, mobile, targetExam, role, avatarUrl, rollNumber } = req.body;
  const ALLOWED_ROLES = ['student', 'faculty', 'admin', 'evaluator', 'content_manager', 'counselor'];
  try {
    const user = await authDB.findUserById(id);
    if (!user) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }
    await authDB.updateProfile(id, {
      fullName: fullName || user.fullName,
      email: email || user.email,
      mobile: mobile !== undefined ? mobile : user.mobile,
      rollNumber: rollNumber !== undefined ? rollNumber : (user as any).rollNumber,
      targetExam: targetExam !== undefined ? targetExam : user.targetExam,
      avatarUrl: avatarUrl !== undefined ? avatarUrl : user.avatarUrl,
      role: role && ALLOWED_ROLES.includes(role) ? role : user.role
    });
    res.json({ success: true, message: 'User profile updated successfully' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── SUPER ADMIN: Auto-Assign Missing Student Roll Numbers ──────────────────
router.post('/users/auto-assign-roll-numbers', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const prefix = req.body.prefix || 'FA-2026-';
    const users = await authDB.getUsers();
    const students = users.filter((u: any) => u.role === 'student' || !u.role);

    // Find highest existing roll number with same prefix to avoid collision
    let counter = 1;
    const existingNums: number[] = [];
    students.forEach((s: any) => {
      const roll = (s as any).rollNumber;
      if (roll && typeof roll === 'string' && roll.startsWith(prefix)) {
        const numPart = parseInt(roll.replace(prefix, ''), 10);
        if (!isNaN(numPart)) existingNums.push(numPart);
      }
    });
    if (existingNums.length > 0) {
      counter = Math.max(...existingNums) + 1;
    }

    let assignedCount = 0;
    for (const student of students) {
      const currentRoll = (student as any).rollNumber;
      if (!currentRoll || String(currentRoll).trim() === '') {
        const newRoll = `${prefix}${String(counter).padStart(4, '0')}`;
        await authDB.updateProfile(student.id, { rollNumber: newRoll });
        counter++;
        assignedCount++;
      }
    }

    res.json({ success: true, message: `Successfully assigned roll numbers to ${assignedCount} students.`, assignedCount });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── ADMIN: Delete User Profile ──────────────────────────────────────────────
router.delete('/users/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  try {
    const ok = await authDB.deleteUser(id);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;

