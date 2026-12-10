import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';

const COOKIE_NAME = 'ls_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12-hour privileged admin session
const MIN_SECRET_LENGTH = 32;
const REVOCATION_SLUG = '_system_admin_revocations';

let cachedRevokedBefore = 0;
const cachedRevokedJtis = new Map<string, number>(); // jti -> exp
let lastRevocationSyncAt = 0;
let lastRevocationSyncHealthy = false;
const REVOCATION_SYNC_TTL_MS = 15 * 1000;

export async function syncAdminRevocationState(force: boolean = false): Promise<boolean> {
  if (!force && lastRevocationSyncHealthy && Date.now() - lastRevocationSyncAt < REVOCATION_SYNC_TTL_MS) {
    return true;
  }
  try {
    const { prisma } = await import('@/lib/prisma');
    const row = await prisma.customPage.findUnique({
      where: { slug: REVOCATION_SLUG },
      select: { content: true },
    });
    if (row?.content) {
      const parsed = JSON.parse(row.content) as {
        revokedBefore?: number;
        revokedJtis?: Array<{ jti: string; exp: number }>;
      };
      if (typeof parsed.revokedBefore === 'number') {
        cachedRevokedBefore = Math.max(cachedRevokedBefore, parsed.revokedBefore);
      }
      if (Array.isArray(parsed.revokedJtis)) {
        const now = Date.now();
        for (const item of parsed.revokedJtis) {
          if (item?.jti && typeof item.exp === 'number' && item.exp > now) {
            cachedRevokedJtis.set(item.jti, item.exp);
          }
        }
      }
    }
    lastRevocationSyncAt = Date.now();
    lastRevocationSyncHealthy = true;
    return true;
  } catch {
    lastRevocationSyncHealthy = false;
    return false;
  }
}

async function persistAdminRevocationState(): Promise<void> {
  const now = Date.now();
  const activeJtis: Array<{ jti: string; exp: number }> = [];
  for (const [jti, exp] of cachedRevokedJtis.entries()) {
    if (exp > now) {
      activeJtis.push({ jti, exp });
    } else {
      cachedRevokedJtis.delete(jti);
    }
  }
  try {
    const { prisma } = await import('@/lib/prisma');
    const payload = JSON.stringify({
      revokedBefore: cachedRevokedBefore,
      revokedJtis: activeJtis.slice(-200),
    });
    await prisma.customPage.upsert({
      where: { slug: REVOCATION_SLUG },
      update: { title: 'System Admin Session Revocations', content: payload, status: 'draft' },
      create: {
        slug: REVOCATION_SLUG,
        title: 'System Admin Session Revocations',
        content: payload,
        status: 'draft',
      },
    });
    lastRevocationSyncAt = Date.now();
  } catch {
    // Best effort persistence
  }
}

export async function revokeAdminSessionToken(token?: string | null): Promise<void> {
  if (!token || typeof token !== 'string') return;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return;
  try {
    const parsed = JSON.parse(Buffer.from(token.slice(0, dotIdx), 'base64url').toString('utf8')) as {
      jti?: string;
      exp?: number;
    };
    if (parsed?.jti && typeof parsed.exp === 'number' && parsed.exp > Date.now()) {
      cachedRevokedJtis.set(parsed.jti, parsed.exp);
      await persistAdminRevocationState();
    }
  } catch {
    // Ignore malformed tokens on revoke
  }
}

export async function revokeAllAdminSessionsBefore(timestampMs: number = Date.now()): Promise<void> {
  cachedRevokedBefore = Math.max(cachedRevokedBefore, timestampMs);
  await persistAdminRevocationState();
}

export function extractAdminSessionTokenFromRequest(request: NextRequest | Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const t = authHeader.substring(7).trim();
    if (t) return t;
  }
  const xAdminToken = request.headers.get('x-admin-token');
  if (xAdminToken && xAdminToken.trim()) return xAdminToken.trim();
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]+)`));
    if (match?.[1]) return match[1];
  }
  return null;
}

export function resetAdminRevocationCacheForTests(): void {
  cachedRevokedBefore = 0;
  cachedRevokedJtis.clear();
  lastRevocationSyncAt = 0;
  lastRevocationSyncHealthy = false;
}

function sanitizeConfigString(str: string): string {
  return (str || '').replace(/[\r\n\t]/g, '').replace(/^["']+|["']+$/g, '').trim();
}

/**
 * Only returns true for server-side configured ADMIN_API_KEY (never hardcoded client passkeys).
 */
export function isMasterAdminSecret(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  const serverApiKey = sanitizeConfigString(process.env.ADMIN_API_KEY || '');
  if (!serverApiKey || serverApiKey.length < 16) return false;
  return safeCompare(val, serverApiKey);
}

let runtimeAdminPassword: string | null = null;

export function setRuntimeAdminPassword(password: string): void {
  runtimeAdminPassword = password;
}

export function getRuntimeAdminPassword(): string | null {
  return runtimeAdminPassword;
}

function getConfig(): { secret: string } | null {
  const rawSecret =
    process.env.ADMIN_SESSION_SECRET ||
    (process.env.NODE_ENV === 'production' ? '' : 'lappy-solution-super-secure-secret-key-32chars-min-2026');
  const secret = sanitizeConfigString(rawSecret || '');
  if (secret.length < MIN_SECRET_LENGTH) {
    return null;
  }
  return { secret };
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function safeCompare(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  return timingSafeEqual(hashA, hashB);
}

export function isBcryptHash(value: string): boolean {
  return typeof value === 'string' && /^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value);
}

export async function hashPassword(plainText: string): Promise<string> {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(plainText, salt);
}

export function isAdminConfigured(): boolean {
  return getConfig() !== null;
}

/**
 * Validates password policy:
 * - 8 to 14 characters in length
 * - Must contain a mix of letters and numbers/special characters
 */
export function validatePasswordPolicy(password: string): { isValid: boolean; error?: string } {
  if (!password || typeof password !== 'string') {
    return { isValid: false, error: 'Password cannot be empty.' };
  }

  if (password.length < 8 || password.length > 14) {
    return {
      isValid: false,
      error: `Password length is ${password.length} characters. It must be strictly between 8 and 14 characters.`,
    };
  }

  const hasLetters = /[a-zA-Z]/.test(password);
  const hasNumbersOrSymbols = /[0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(password);

  if (!hasLetters || !hasNumbersOrSymbols) {
    return {
      isValid: false,
      error: 'Password must be mixed (must contain both letters and numbers/symbols).',
    };
  }

  return { isValid: true };
}

/**
 * Verifies submitted admin password strictly (exact bytes, no trimming, no weak backdoor list):
 * 1. Database SiteSettings.adminPassword (Bcrypt hash or timing-safe string) if configured.
 * 2. Environment ADMIN_PASSWORD (timing-safe).
 * 3. Initial bootstrap fallback ONLY if neither DB nor env password exists, triggering Bcrypt auto-migration.
 */
export async function verifyAndCheckAdminPassword(
  password: string
): Promise<{ isValid: boolean; needsMigration?: boolean }> {
  if (typeof password !== 'string' || !password || password.length > 128) {
    return { isValid: false };
  }

  // 1. Check runtime cache (only valid Bcrypt or explicit server env set during this process)
  if (runtimeAdminPassword) {
    if (isBcryptHash(runtimeAdminPassword)) {
      const match = await bcrypt.compare(password, runtimeAdminPassword);
      if (match) return { isValid: true, needsMigration: false };
    } else if (safeCompare(password, runtimeAdminPassword)) {
      return { isValid: true, needsMigration: false };
    }
  }

  // 2. Check Database SiteSettings.adminPassword (authoritative customized password)
  let hasDbPassword = false;
  try {
    const { prisma } = await import('@/lib/prisma');
    const settings = await prisma.siteSettings
      .findUnique({
        where: { id: 'default' },
        select: { adminPassword: true } as any,
      })
      .catch(() => null);

    const dbPass = settings && typeof (settings as any).adminPassword === 'string'
      ? (settings as any).adminPassword
      : '';

    if (dbPass) {
      hasDbPassword = true;
      if (isBcryptHash(dbPass)) {
        const match = await bcrypt.compare(password, dbPass);
        if (match) {
          runtimeAdminPassword = dbPass;
          return { isValid: true, needsMigration: false };
        }
      } else if (safeCompare(password, dbPass)) {
        runtimeAdminPassword = dbPass;
        return { isValid: true, needsMigration: true };
      }
    }
  } catch {}

  // 3. Check process.env.ADMIN_PASSWORD (exact timing-safe compare)
  const envPass = sanitizeConfigString(process.env.ADMIN_PASSWORD || '');
  if (envPass) {
    if (safeCompare(password, envPass)) {
      return { isValid: true, needsMigration: !hasDbPassword };
    }
    return { isValid: false };
  }

  // 4. Require explicit environment ADMIN_PASSWORD or DB Bcrypt password (no hardcoded default password)
  return { isValid: false };
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const result = await verifyAndCheckAdminPassword(password);
  return result.isValid;
}

export async function migrateAdminPassword(plainPassword: string): Promise<boolean> {
  try {
    const { prisma } = await import('@/lib/prisma');
    const hashed = await hashPassword(plainPassword);
    await prisma.siteSettings.upsert({
      where: { id: 'default' },
      update: { adminPassword: hashed },
      create: { id: 'default', adminPassword: hashed },
    });
    runtimeAdminPassword = hashed;
    return true;
  } catch (err) {
    console.warn('[SECURITY] Failed to auto-migrate admin password to Bcrypt:', err);
    return false;
  }
}

export function createAdminSession(issuedAtMs: number = Date.now()): string {
  const config = getConfig();
  if (!config) throw new Error('Admin authentication is not configured on the server.');
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      jti: randomUUID(),
      iat: issuedAtMs,
      exp: issuedAtMs + SESSION_TTL_MS,
    })
  ).toString('base64url');
  return `${payload}.${sign(payload, config.secret)}`;
}

export function verifyAdminSessionToken(cookieValue?: string | null): boolean {
  if (!cookieValue || typeof cookieValue !== 'string') return false;

  const config = getConfig();
  if (!config) return false;

  const parts = cookieValue.split('.');
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;

  const expected = sign(payload, config.secret);
  if (!safeCompare(signature, expected)) return false;

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      jti?: string;
      iat?: number;
      exp?: number;
    };
    const isValidShape =
      (session.role === 'admin' || session.role === 'owner') &&
      typeof session.exp === 'number' &&
      session.exp > Date.now();
    if (!isValidShape) return false;
    if (session.jti && cachedRevokedJtis.has(session.jti)) return false;
    if (cachedRevokedBefore > 0 && (typeof session.iat !== 'number' || session.iat < cachedRevokedBefore)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function verifyAdminSessionActive(request: NextRequest | Request): Promise<boolean> {
  const synced = await syncAdminRevocationState();
  // Fail-secure in production if revocation storage cannot be synced on a cold instance
  if (!synced && process.env.NODE_ENV === 'production' && lastRevocationSyncAt === 0) {
    return false;
  }
  return hasAdminSession(request);
}

export function hasAdminSession(request: NextRequest | Request): boolean {
  // 1. Optional server-only ADMIN_API_KEY (never hardcoded client passkeys)
  const adminKey =
    request.headers.get('x-admin-key') ||
    request.headers.get('x-admin-password') ||
    request.headers.get('x-master-key');
  if (adminKey && isMasterAdminSecret(adminKey)) {
    return true;
  }

  // 2. Signed Bearer session token
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearerToken = authHeader.substring(7).trim();
    if (verifyAdminSessionToken(bearerToken)) return true;
  }

  // 3. Dedicated x-admin-token header (signed session token only)
  const xAdminToken = request.headers.get('x-admin-token');
  if (xAdminToken && verifyAdminSessionToken(xAdminToken.trim())) {
    return true;
  }

  // 4. HttpOnly ls_admin_session cookie (signed session token only)
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]+)`));
    const cookie = match?.[1];
    if (cookie && verifyAdminSessionToken(cookie)) return true;
  }

  return false;
}

export const adminSessionCookie = {
  name: COOKIE_NAME,
  options: {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  },
};
