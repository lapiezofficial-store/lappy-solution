import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { hasAdminSession, verifyAdminPassword } from '@/lib/adminAuth';

const STAFF_COOKIE_NAME = 'ls_staff_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours for staff/manager sessions
const FALLBACK_PIN = '1234';
const STAFF_REVOCATION_SLUG = '_system_staff_revocations';

let cachedStaffRevokedBefore = 0;
const cachedStaffRevokedJtis = new Map<string, number>();
const cachedStaffUserRevokedAt = new Map<string, number>();
let lastStaffRevocationSyncAt = 0;
let lastStaffRevocationSyncHealthy = false;
const STAFF_REVOCATION_SYNC_TTL_MS = 15 * 1000;

export async function syncStaffRevocationState(force: boolean = false): Promise<boolean> {
  if (!force && lastStaffRevocationSyncHealthy && Date.now() - lastStaffRevocationSyncAt < STAFF_REVOCATION_SYNC_TTL_MS) {
    return true;
  }
  try {
    const row = await prisma.customPage.findUnique({
      where: { slug: STAFF_REVOCATION_SLUG },
      select: { content: true },
    });
    if (row?.content) {
      const parsed = JSON.parse(row.content) as {
        revokedBefore?: number;
        revokedJtis?: Array<{ jti: string; exp: number }>;
        revokedUsers?: Record<string, number>;
      };
      if (typeof parsed.revokedBefore === 'number') {
        cachedStaffRevokedBefore = Math.max(cachedStaffRevokedBefore, parsed.revokedBefore);
      }
      if (Array.isArray(parsed.revokedJtis)) {
        const now = Date.now();
        for (const item of parsed.revokedJtis) {
          if (item?.jti && typeof item.exp === 'number' && item.exp > now) {
            cachedStaffRevokedJtis.set(item.jti, item.exp);
          }
        }
      }
      if (parsed.revokedUsers && typeof parsed.revokedUsers === 'object') {
        for (const [uid, ts] of Object.entries(parsed.revokedUsers)) {
          if (uid && typeof ts === 'number') {
            cachedStaffUserRevokedAt.set(uid, Math.max(cachedStaffUserRevokedAt.get(uid) || 0, ts));
          }
        }
      }
    }
    lastStaffRevocationSyncAt = Date.now();
    lastStaffRevocationSyncHealthy = true;
    return true;
  } catch {
    lastStaffRevocationSyncHealthy = false;
    return false;
  }
}

async function persistStaffRevocationState(): Promise<void> {
  const now = Date.now();
  const activeJtis: Array<{ jti: string; exp: number }> = [];
  for (const [jti, exp] of cachedStaffRevokedJtis.entries()) {
    if (exp > now) activeJtis.push({ jti, exp });
    else cachedStaffRevokedJtis.delete(jti);
  }
  const revokedUsersObj: Record<string, number> = {};
  for (const [uid, ts] of cachedStaffUserRevokedAt.entries()) {
    if (now - ts < SESSION_TTL_MS + 60_000) revokedUsersObj[uid] = ts;
    else cachedStaffUserRevokedAt.delete(uid);
  }
  try {
    const content = JSON.stringify({
      revokedBefore: cachedStaffRevokedBefore,
      revokedJtis: activeJtis.slice(-300),
      revokedUsers: revokedUsersObj,
    });
    await prisma.customPage.upsert({
      where: { slug: STAFF_REVOCATION_SLUG },
      update: { title: 'System Staff Session Revocations', content, status: 'draft' },
      create: { slug: STAFF_REVOCATION_SLUG, title: 'System Staff Session Revocations', content, status: 'draft' },
    });
    lastStaffRevocationSyncAt = Date.now();
    lastStaffRevocationSyncHealthy = true;
  } catch {
    lastStaffRevocationSyncHealthy = false;
  }
}

export async function revokeStaffSessionToken(token?: string | null): Promise<void> {
  if (!token || typeof token !== 'string') return;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return;
  try {
    const parsed = JSON.parse(Buffer.from(token.slice(0, dotIdx), 'base64url').toString('utf8')) as {
      jti?: string;
      exp?: number;
    };
    if (parsed?.jti && typeof parsed.exp === 'number' && parsed.exp > Date.now()) {
      cachedStaffRevokedJtis.set(parsed.jti, parsed.exp);
      await persistStaffRevocationState();
    }
  } catch {
    // ignore malformed token
  }
}

export async function revokeStaffUserSessions(staffId: string, beforeMs: number = Date.now()): Promise<void> {
  if (!staffId) return;
  cachedStaffUserRevokedAt.set(staffId, Math.max(cachedStaffUserRevokedAt.get(staffId) || 0, beforeMs));
  await persistStaffRevocationState();
}

export function extractStaffTokenFromRequest(request: NextRequest | Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const t = authHeader.substring(7).trim();
    if (t) return t;
  }
  const xStaffToken = request.headers.get('x-staff-token');
  if (xStaffToken && xStaffToken.trim()) return xStaffToken.trim();
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(new RegExp(`(?:^|; )${STAFF_COOKIE_NAME}=([^;]+)`));
    if (match?.[1]) return match[1];
  }
  return null;
}

export function resetStaffRevocationCacheForTests(): void {
  cachedStaffRevokedBefore = 0;
  cachedStaffRevokedJtis.clear();
  cachedStaffUserRevokedAt.clear();
  lastStaffRevocationSyncAt = 0;
  lastStaffRevocationSyncHealthy = false;
}

function getSecret(): string {
  const configured = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Staff session secret is not configured in production.');
  }
  return 'lappy-solution-super-secure-secret-key-32chars-min-2026';
}

function sanitize(str: string): string {
  return (str || '').replace(/[\r\n\t]/g, '').trim();
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function safeCompare(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export async function verifyStaffPin(pinOrPassword: string): Promise<boolean> {
  if (typeof pinOrPassword !== 'string' || !pinOrPassword || pinOrPassword.length > 128) {
    return false;
  }

  // 1. Allow Super Admin master password to authenticate on staff terminal
  const isAdminValid = await verifyAdminPassword(pinOrPassword);
  if (isAdminValid) return true;

  // 2. Check DB SiteSettings.staffPin (authoritative configured PIN)
  let dbPin = '';
  try {
    const settings = await prisma.siteSettings.findUnique({
      where: { id: 'default' },
      select: { staffPin: true },
    });
    dbPin = sanitize(settings?.staffPin || '');
    if (dbPin) {
      return safeCompare(pinOrPassword, dbPin);
    }
  } catch (err) {
    console.error('Error fetching staffPin from database:', err);
  }

  // 3. Check process.env.STAFF_PIN
  const envPin = sanitize(process.env.STAFF_PIN || '');
  if (envPin) {
    return safeCompare(pinOrPassword, envPin);
  }

  // 4. Initial bootstrap PIN ONLY in non-production when neither DB nor env PIN exists
  if (process.env.NODE_ENV !== 'production') {
    return safeCompare(pinOrPassword, FALLBACK_PIN);
  }
  return false;
}

export interface StaffSessionDetails {
  staffId?: string;
  staffCode?: string;
  staffName?: string;
  role?: string;
  canHandleOrders?: boolean;
  canHandleWarranty?: boolean;
}

export async function verifyStaffCredentials(identifier: string, password: string): Promise<{
  ok: boolean;
  error?: string;
  staff?: {
    id: string;
    staffCode: string;
    name: string;
    phone: string;
    role: string;
    canHandleOrders: boolean;
    canHandleWarranty: boolean;
  };
}> {
  const cleanId = sanitize(identifier);
  const cleanPass = sanitize(password);
  if (!cleanId || !cleanPass) {
    return { ok: false, error: 'Please enter your Staff ID/Phone and Password.' };
  }

  const digitsOnly = cleanId.replace(/\D/g, '').slice(-10);
  try {
    const staff = await prisma.staffUser.findFirst({
      where: {
        OR: [
          { staffCode: cleanId.toUpperCase() },
          ...(digitsOnly ? [{ phone: digitsOnly }] : []),
          { phone: cleanId },
        ],
      },
    });

    if (!staff) {
      return { ok: false, error: 'Staff ID or Phone number not found.' };
    }

    if (staff.isBlocked || (staff as any).isActive === false) {
      return { ok: false, error: 'Your account has been deactivated by Admin.' };
    }

    const match = await bcrypt.compare(cleanPass, staff.password);
    if (!match) {
      return { ok: false, error: 'Incorrect password. Please enter a valid password.' };
    }

    await prisma.staffUser.update({
      where: { id: staff.id },
      data: { lastActiveAt: new Date() },
    }).catch(() => {});

    return {
      ok: true,
      staff: {
        id: staff.id,
        staffCode: staff.staffCode,
        name: staff.name,
        phone: staff.phone,
        role: staff.role,
        canHandleOrders: staff.canHandleOrders,
        canHandleWarranty: staff.canHandleWarranty,
      },
    };
  } catch (err) {
    console.error('Staff credential verification error:', err);
    return { ok: false, error: 'Verification failed' };
  }
}

export function createStaffSession(
  staffName: string = 'Staff Desk',
  details: StaffSessionDetails = {},
  issuedAtMs: number = Date.now()
): string {
  const secret = getSecret();
  const payload = Buffer.from(
    JSON.stringify({
      role: details.role || 'staff',
      name: staffName,
      staffId: details.staffId || undefined,
      staffCode: details.staffCode || undefined,
      canHandleOrders: details.canHandleOrders ?? true,
      canHandleWarranty: details.canHandleWarranty ?? true,
      jti: randomUUID(),
      iat: issuedAtMs,
      exp: issuedAtMs + SESSION_TTL_MS,
    })
  ).toString('base64url');

  return `${payload}.${sign(payload, secret)}`;
}

export function verifyStaffSessionToken(token?: string | null): { isValid: boolean } & StaffSessionDetails {
  if (!token || typeof token !== 'string') return { isValid: false };

  let secret: string;
  try {
    secret = getSecret();
  } catch {
    return { isValid: false };
  }
  const parts = token.split('.');
  if (parts.length !== 2) return { isValid: false };
  const [payload, signature] = parts;
  if (!payload || !signature) return { isValid: false };

  const expected = sign(payload, secret);
  if (!safeCompare(signature, expected)) return { isValid: false };

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      name?: string;
      staffId?: string;
      staffCode?: string;
      canHandleOrders?: boolean;
      canHandleWarranty?: boolean;
      jti?: string;
      iat?: number;
      exp?: number;
    };
    if (
      session.role &&
      typeof session.exp === 'number' &&
      session.exp > Date.now()
    ) {
      if (session.jti && cachedStaffRevokedJtis.has(session.jti)) {
        return { isValid: false };
      }
      if (cachedStaffRevokedBefore > 0 && (typeof session.iat !== 'number' || session.iat < cachedStaffRevokedBefore)) {
        return { isValid: false };
      }
      if (session.staffId) {
        const userCutoff = cachedStaffUserRevokedAt.get(session.staffId);
        if (userCutoff && (typeof session.iat !== 'number' || session.iat < userCutoff)) {
          return { isValid: false };
        }
      }
      return {
        isValid: true,
        staffName: session.name || 'Staff Desk',
        staffId: session.staffId,
        staffCode: session.staffCode,
        role: session.role,
        canHandleOrders: session.canHandleOrders ?? true,
        canHandleWarranty: session.canHandleWarranty ?? true,
      };
    }
  } catch {
    return { isValid: false };
  }

  return { isValid: false };
}

export function hasStaffOrAdminSession(request: NextRequest | Request): { authorized: boolean } & StaffSessionDetails {
  // If request has admin session, automatically authorize
  if (hasAdminSession(request)) {
    return {
      authorized: true,
      staffName: 'Super Admin',
      role: 'ADMIN',
      canHandleOrders: true,
      canHandleWarranty: true,
    };
  }

  // Check header Authorization: Bearer <token>
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.substring(7).trim();
    const result = verifyStaffSessionToken(token);
    if (result.isValid) return { authorized: true, ...result };
  }

  // Check x-staff-token header
  const xStaffToken = request.headers.get('x-staff-token');
  if (xStaffToken) {
    const result = verifyStaffSessionToken(xStaffToken.trim());
    if (result.isValid) return { authorized: true, ...result };
  }

  // Check cookie ls_staff_session
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(new RegExp(`(?:^|; )${STAFF_COOKIE_NAME}=([^;]+)`));
    const cookie = match?.[1];
    if (cookie) {
      const result = verifyStaffSessionToken(cookie);
      if (result.isValid) return { authorized: true, ...result };
    }
  }

  return { authorized: false };
}

export function hasManagerOrAdminSession(request: NextRequest | Request): { authorized: boolean } & StaffSessionDetails {
  const session = hasStaffOrAdminSession(request);
  const roleUpper = String(session.role || '').trim().toUpperCase();
  if (session.authorized && (roleUpper === 'ADMIN' || roleUpper === 'SUPER_ADMIN' || roleUpper === 'MANAGER')) {
    return { ...session, role: roleUpper === 'MANAGER' ? 'MANAGER' : 'ADMIN' };
  }
  return { authorized: false };
}

export const staffSessionCookie = {
  name: STAFF_COOKIE_NAME,
  options: {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  },
};
