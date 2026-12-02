import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { prisma } from '@/lib/prisma';

export const MAX_PASSWORD_LENGTH = 128;

const RATE_LIMIT_SLUG = '_system_rate_limits';
const PENDING_DEVICE_COOKIE = 'lapiez_pending_device';
export const RIDER_COOKIE_NAME = 'ls_rider_session';

const ALLOWED_ORIGINS = new Set([
  'https://www.lapiez.com',
  'https://lapiez.com',
  'https://lappy-solution.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

function getSecuritySecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.DEVICE_SECURITY_SECRET ||
    'lappy-solution-super-secure-secret-key-32chars-min-2026'
  );
}

function getRiderJwtSecret(): string {
  return (
    process.env.JWT_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    'lapiez-rider-secret-key-2026'
  );
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

/**
 * Verifies same-origin for browser state-changing requests (defense-in-depth against CSRF).
 * Allows non-browser requests with no Origin/Referer (e.g. Android WebView / server-to-server).
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const host = request.headers.get('host');

  const checkOriginUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (ALLOWED_ORIGINS.has(parsed.origin)) return true;
      if (host && parsed.host === host) return true;
      if (parsed.hostname.endsWith('.lapiez.com') || parsed.hostname.endsWith('.vercel.app')) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  if (origin) {
    return checkOriginUrl(origin);
  }
  if (referer) {
    return checkOriginUrl(referer);
  }
  return true;
}

export function csrfForbiddenResponse() {
  return NextResponse.json({ error: 'Cross-origin request forbidden.' }, { status: 403 });
}

interface RateLimitEntry {
  attempts: number;
  resetAt: number;
}

const memoryRateLimits = new Map<string, RateLimitEntry>();
let lastDbLoadAt = 0;

async function loadPersistedRateLimits(): Promise<Record<string, RateLimitEntry>> {
  try {
    const rec = await prisma.customPage.findUnique({ where: { slug: RATE_LIMIT_SLUG } });
    if (rec?.content) {
      const parsed = JSON.parse(rec.content);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

async function savePersistedRateLimits(entries: Record<string, RateLimitEntry>): Promise<void> {
  const now = Date.now();
  const pruned: Record<string, RateLimitEntry> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (v && typeof v.resetAt === 'number' && v.resetAt > now) {
      pruned[k] = v;
    }
  }
  try {
    await prisma.customPage.upsert({
      where: { slug: RATE_LIMIT_SLUG },
      update: { content: JSON.stringify(pruned), status: 'draft' },
      create: {
        slug: RATE_LIMIT_SLUG,
        title: 'System Auth Rate Limits',
        content: JSON.stringify(pruned),
        status: 'draft',
      },
    });
  } catch {}
}

export async function checkRateLimit(
  key: string,
  maxAttempts: number = 5,
  windowMs: number = 15 * 60 * 1000,
  persist: boolean = true
): Promise<{ isBlocked: boolean; retryAfterSeconds: number }> {
  const now = Date.now();

  if (memoryRateLimits.size > 2000) {
    for (const [k, v] of memoryRateLimits.entries()) {
      if (v.resetAt <= now) memoryRateLimits.delete(k);
    }
  }

  let record = memoryRateLimits.get(key);

  if (persist && (!record || now - lastDbLoadAt > 10000)) {
    const dbMap = await loadPersistedRateLimits();
    lastDbLoadAt = now;
    for (const [k, v] of Object.entries(dbMap)) {
      if (v && v.resetAt > now) {
        const mem = memoryRateLimits.get(k);
        if (!mem || v.attempts > mem.attempts) {
          memoryRateLimits.set(k, v);
        }
      }
    }
    record = memoryRateLimits.get(key);
  }

  if (!record || record.resetAt <= now) {
    return { isBlocked: false, retryAfterSeconds: 0 };
  }

  if (record.attempts >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
    return { isBlocked: true, retryAfterSeconds };
  }

  return { isBlocked: false, retryAfterSeconds: 0 };
}

export async function recordRateLimitFailure(
  key: string,
  windowMs: number = 15 * 60 * 1000,
  persist: boolean = true
): Promise<{ attempts: number; retryAfterSeconds: number }> {
  const now = Date.now();
  let record = memoryRateLimits.get(key);
  if (!record || record.resetAt <= now) {
    record = { attempts: 1, resetAt: now + windowMs };
  } else {
    record = { attempts: record.attempts + 1, resetAt: record.resetAt };
  }
  memoryRateLimits.set(key, record);

  if (persist) {
    const dbMap = await loadPersistedRateLimits();
    const existing = dbMap[key];
    if (existing && existing.resetAt > now) {
      dbMap[key] = {
        attempts: Math.max(existing.attempts + 1, record.attempts),
        resetAt: Math.max(existing.resetAt, record.resetAt),
      };
    } else {
      dbMap[key] = record;
    }
    memoryRateLimits.set(key, dbMap[key]);
    await savePersistedRateLimits(dbMap);
    record = dbMap[key];
  }

  return {
    attempts: record.attempts,
    retryAfterSeconds: Math.max(1, Math.ceil((record.resetAt - now) / 1000)),
  };
}

export async function clearRateLimit(key: string, persist: boolean = true): Promise<void> {
  memoryRateLimits.delete(key);
  if (persist) {
    const dbMap = await loadPersistedRateLimits();
    if (dbMap[key]) {
      delete dbMap[key];
      await savePersistedRateLimits(dbMap);
    }
  }
}

export function rateLimitErrorResponse(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: `Too many attempts. Please try again in ${retryAfterSeconds}s.` },
    {
      status: 429,
      headers: {
        'Retry-After': String(Math.max(1, retryAfterSeconds)),
        'Cache-Control': 'no-store',
      },
    }
  );
}

/**
 * Signed short-lived cookie binding a browser to a pending 2FA device approval
 * ONLY after Step-1 admin password verification succeeded.
 */
export function createPendingDeviceCookieValue(deviceId: string): string {
  const exp = Date.now() + 30 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ deviceId, exp })).toString('base64url');
  const sig = createHmac('sha256', getSecuritySecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyPendingDeviceCookie(request: Request, deviceId: string): boolean {
  if (!deviceId) return false;
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return false;
  const match = cookieHeader.match(new RegExp(`(?:^|; )${PENDING_DEVICE_COOKIE}=([^;]+)`));
  const raw = match?.[1];
  if (!raw) return false;

  const parts = raw.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = createHmac('sha256', getSecuritySecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      deviceId?: string;
      exp?: number;
    };
    return (
      decoded.deviceId === deviceId &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

export const pendingDeviceCookie = {
  name: PENDING_DEVICE_COOKIE,
  options: {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 60,
  },
};

export function signRiderToken(rider: { id: string; phone: string }): string {
  return jwt.sign({ id: rider.id, phone: rider.phone, role: 'RIDER' }, getRiderJwtSecret(), {
    expiresIn: '30d',
  });
}

export function requireRiderSession(request: Request): {
  authorized: boolean;
  riderId?: string;
  phone?: string;
} {
  let token = '';
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    token = authHeader.substring(7).trim();
  }
  if (!token) {
    token = request.headers.get('x-rider-token')?.trim() || '';
  }
  if (!token) {
    const cookieHeader = request.headers.get('cookie');
    if (cookieHeader) {
      const match = cookieHeader.match(new RegExp(`(?:^|; )${RIDER_COOKIE_NAME}=([^;]+)`));
      if (match?.[1]) token = match[1];
    }
  }
  if (!token) return { authorized: false };

  try {
    const decoded = jwt.verify(token, getRiderJwtSecret()) as {
      id?: string;
      phone?: string;
      role?: string;
    };
    if (decoded && decoded.role === 'RIDER' && decoded.id) {
      return { authorized: true, riderId: decoded.id, phone: decoded.phone };
    }
  } catch {}
  return { authorized: false };
}

export const riderSessionCookie = {
  name: RIDER_COOKIE_NAME,
  options: {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  },
};
