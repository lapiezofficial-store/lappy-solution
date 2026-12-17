import { createHmac, timingSafeEqual } from 'crypto';
import type { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { hasStaffOrAdminSession } from '@/lib/staffAuth';
import { requireRiderSession } from '@/lib/security';

export const CUSTOMER_COOKIE_NAME = 'ls_customer_session_v2';
const CUSTOMER_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const RESOURCE_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 90; // 90 days

export interface CustomerSessionPayload {
  sub?: string;
  email?: string;
  phone?: string;
  orderIds?: string[];
  claimIds?: string[];
  iat: number;
  exp: number;
}

export interface OrderOwnershipRecord {
  orderId: string;
  customerId?: string | null;
  customerEmail?: string | null;
  phone?: string | null;
  riderId?: string | null;
}

export interface ClaimOwnershipRecord {
  claimId: string;
  orderId?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
}

export type OwnershipActor =
  | 'ADMIN'
  | 'MANAGER'
  | 'STAFF'
  | 'RIDER'
  | 'CUSTOMER_AUTH'
  | 'CUSTOMER_ORDER'
  | 'CUSTOMER_CLAIM'
  | 'TOKEN'
  | 'POSSESSION';

export interface OwnershipCheckResult {
  authorized: boolean;
  actor: OwnershipActor | null;
  hasAnyCredentials: boolean;
}

export function normalizePhone10(value?: string | null): string {
  if (!value || typeof value !== 'string') return '';
  const digits = value.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function getCustomerAuthSecret(): string {
  const base =
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.DEVICE_SECURITY_SECRET ||
    process.env.JWT_SECRET;

  if (base && base.trim().length >= 16) {
    return createHmac('sha256', base.trim()).update('lapiez-customer-auth-v2').digest('hex');
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Customer session secret is not configured in production.');
  }
  return createHmac('sha256', 'lapiez-dev-local-customer-auth-secret-only')
    .update('lapiez-customer-auth-v2')
    .digest('hex');
}

function signData(data: string): string {
  return createHmac('sha256', getCustomerAuthSecret()).update(data).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function parseCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const raw = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export function createCustomerSessionToken(
  input: Omit<CustomerSessionPayload, 'iat' | 'exp'>,
  ttlMs: number = CUSTOMER_SESSION_TTL_MS
): string {
  const now = Date.now();
  const payloadObj: CustomerSessionPayload = {
    ...(input.sub ? { sub: input.sub.trim() } : {}),
    ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
    ...(normalizePhone10(input.phone) ? { phone: normalizePhone10(input.phone) } : {}),
    ...(Array.isArray(input.orderIds) && input.orderIds.length > 0
      ? { orderIds: [...new Set(input.orderIds.map((id) => id.trim()).filter(Boolean))].slice(-50) }
      : {}),
    ...(Array.isArray(input.claimIds) && input.claimIds.length > 0
      ? { claimIds: [...new Set(input.claimIds.map((id) => id.trim()).filter(Boolean))].slice(-30) }
      : {}),
    iat: now,
    exp: now + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  return `${encoded}.${signData(encoded)}`;
}

export function verifyCustomerSessionToken(token?: string | null): CustomerSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  try {
    const expected = signData(encoded);
    if (!safeEqual(sig, expected)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as CustomerSessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getVerifiedCustomerSession(request: Request): CustomerSessionPayload | null {
  const headerToken = request.headers.get('x-customer-token')?.trim();
  if (headerToken) {
    const verified = verifyCustomerSessionToken(headerToken);
    if (verified) return verified;
  }
  const cookieToken = parseCookie(request, CUSTOMER_COOKIE_NAME);
  if (cookieToken) {
    return verifyCustomerSessionToken(cookieToken);
  }
  return null;
}

export function getCustomerSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: CUSTOMER_SESSION_TTL_MS / 1000,
  };
}

export function mergeAndSetCustomerSessionCookie(
  response: NextResponse,
  request: Request,
  updates: {
    sub?: string;
    email?: string;
    phone?: string;
    addOrderId?: string;
    addClaimId?: string;
  }
): string {
  const existing = getVerifiedCustomerSession(request);
  const mergedOrderIds = [...(existing?.orderIds || [])];
  if (updates.addOrderId && updates.addOrderId.trim()) {
    mergedOrderIds.push(updates.addOrderId.trim());
  }
  const mergedClaimIds = [...(existing?.claimIds || [])];
  if (updates.addClaimId && updates.addClaimId.trim()) {
    mergedClaimIds.push(updates.addClaimId.trim());
  }

  const nextToken = createCustomerSessionToken({
    sub: updates.sub || existing?.sub,
    email: updates.email || existing?.email,
    phone: updates.phone || existing?.phone,
    orderIds: mergedOrderIds,
    claimIds: mergedClaimIds,
  });

  response.cookies.set(CUSTOMER_COOKIE_NAME, nextToken, getCustomerSessionCookieOptions());
  return nextToken;
}

export function clearCustomerSessionCookie(response: NextResponse): void {
  response.cookies.set(CUSTOMER_COOKIE_NAME, '', {
    ...getCustomerSessionCookieOptions(),
    maxAge: 0,
  });
}

type ResourceKind = 'o' | 'c' | 's' | 'q' | 'upi';

function signResourceToken(kind: ResourceKind, resourceId: string, ttlMs: number = RESOURCE_TOKEN_TTL_MS): string {
  const exp = Date.now() + ttlMs;
  const payload = Buffer.from(`${kind}:${resourceId.trim().toUpperCase()}:${exp}`, 'utf8').toString('base64url');
  return `${payload}.${signData(`res:${payload}`)}`;
}

function verifyResourceToken(kind: ResourceKind, resourceId: string, token?: string | null): boolean {
  if (!resourceId || !token || typeof token !== 'string') return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  try {
    const expected = signData(`res:${payload}`);
    if (!safeEqual(sig, expected)) return false;
    const raw = Buffer.from(payload, 'base64url').toString('utf8');
    const [tokenKind, tokenId, expStr] = raw.split(':');
    const exp = Number(expStr);
    if (tokenKind !== kind || !tokenId || !Number.isFinite(exp) || exp <= Date.now()) {
      return false;
    }
    return tokenId === resourceId.trim().toUpperCase();
  } catch {
    return false;
  }
}

export function signOrderAccessToken(orderId: string): string {
  return signResourceToken('o', orderId);
}

export function signCheckoutUpiToken(fingerprint: string): string {
  return signResourceToken('upi', fingerprint, 24 * 60 * 60 * 1000);
}

export function verifyCheckoutUpiToken(fingerprint: string, token: string): boolean {
  return verifyResourceToken('upi', fingerprint, token);
}

export function verifyOrderAccessToken(orderId: string, token?: string | null): boolean {
  return verifyResourceToken('o', orderId, token);
}

export function signClaimAccessToken(claimId: string): string {
  return signResourceToken('c', claimId);
}

export function verifyClaimAccessToken(claimId: string, token?: string | null): boolean {
  return verifyResourceToken('c', claimId, token);
}

export function signServiceBillAccessToken(ticketCode: string): string {
  return signResourceToken('s', ticketCode);
}

export function verifyServiceBillAccessToken(ticketCode: string, token?: string | null): boolean {
  return verifyResourceToken('s', ticketCode, token);
}

export function signQuotationAccessToken(quoteCode: string): string {
  return signResourceToken('q', quoteCode);
}

export function verifyQuotationAccessToken(quoteCode: string, token?: string | null): boolean {
  return verifyResourceToken('q', quoteCode, token);
}

export function extractAccessTokenFromRequest(
  request: Request,
  headerName: 'x-order-token' | 'x-claim-token' | 'x-service-token' | 'x-quote-token'
): string | null {
  const fromHeader = request.headers.get(headerName)?.trim();
  if (fromHeader) return fromHeader;
  try {
    const { searchParams } = new URL(request.url);
    const fromQuery = searchParams.get('token')?.trim();
    if (fromQuery) return fromQuery;
  } catch {
    // ignore URL parse error
  }
  return null;
}

export function extractVerifyPhoneFromRequest(request: Request): string {
  // Only accept verification phone via HTTP header so customer PII never appears in URLs, history, or server access logs
  const headerPhone = request.headers.get('x-verify-phone');
  if (headerPhone) {
    const norm = normalizePhone10(headerPhone);
    if (norm) return norm;
  }
  return '';
}

export function authorizeOrderOwner(
  request: Request,
  order: OrderOwnershipRecord
): OwnershipCheckResult {
  const staffSession = hasStaffOrAdminSession(request);
  if (staffSession.authorized) {
    const roleUpper = String(staffSession.role || 'STAFF').toUpperCase();
    const actor: OwnershipActor =
      roleUpper === 'ADMIN' || roleUpper === 'SUPER_ADMIN'
        ? 'ADMIN'
        : roleUpper === 'MANAGER'
          ? 'MANAGER'
          : 'STAFF';
    return { authorized: true, actor, hasAnyCredentials: true };
  }

  const riderSession = requireRiderSession(request);
  if (riderSession.authorized) {
    if (order.riderId && riderSession.riderId === order.riderId) {
      return { authorized: true, actor: 'RIDER', hasAnyCredentials: true };
    }
    return { authorized: false, actor: null, hasAnyCredentials: true };
  }

  const orderToken = extractAccessTokenFromRequest(request, 'x-order-token');
  if (orderToken && verifyOrderAccessToken(order.orderId, orderToken)) {
    return { authorized: true, actor: 'TOKEN', hasAnyCredentials: true };
  }

  const verifyPhone = extractVerifyPhoneFromRequest(request);
  const orderPhone = normalizePhone10(order.phone);
  if (verifyPhone && orderPhone && verifyPhone === orderPhone) {
    return { authorized: true, actor: 'POSSESSION', hasAnyCredentials: true };
  }

  const custSession = getVerifiedCustomerSession(request);
  if (!custSession) {
    return {
      authorized: false,
      actor: null,
      hasAnyCredentials: Boolean(orderToken || verifyPhone),
    };
  }

  const normalizedOrderId = order.orderId.trim().toUpperCase();
  if (
    Array.isArray(custSession.orderIds) &&
    custSession.orderIds.some((id) => id.trim().toUpperCase() === normalizedOrderId)
  ) {
    return { authorized: true, actor: 'CUSTOMER_ORDER', hasAnyCredentials: true };
  }

  if (custSession.sub && order.customerId && custSession.sub === order.customerId.trim()) {
    return { authorized: true, actor: 'CUSTOMER_AUTH', hasAnyCredentials: true };
  }

  if (custSession.phone && orderPhone && normalizePhone10(custSession.phone) === orderPhone) {
    return { authorized: true, actor: 'CUSTOMER_AUTH', hasAnyCredentials: true };
  }

  if (
    custSession.email &&
    order.customerEmail &&
    custSession.email.trim().toLowerCase() === order.customerEmail.trim().toLowerCase()
  ) {
    return { authorized: true, actor: 'CUSTOMER_AUTH', hasAnyCredentials: true };
  }

  return { authorized: false, actor: null, hasAnyCredentials: true };
}

export function authorizeClaimOwner(
  request: Request,
  claim: ClaimOwnershipRecord
): OwnershipCheckResult {
  const staffSession = hasStaffOrAdminSession(request);
  if (staffSession.authorized) {
    const roleUpper = String(staffSession.role || 'STAFF').toUpperCase();
    const actor: OwnershipActor =
      roleUpper === 'ADMIN' || roleUpper === 'SUPER_ADMIN'
        ? 'ADMIN'
        : roleUpper === 'MANAGER'
          ? 'MANAGER'
          : 'STAFF';
    return { authorized: true, actor, hasAnyCredentials: true };
  }

  const claimToken = extractAccessTokenFromRequest(request, 'x-claim-token');
  if (claimToken && verifyClaimAccessToken(claim.claimId, claimToken)) {
    return { authorized: true, actor: 'TOKEN', hasAnyCredentials: true };
  }

  const verifyPhone = extractVerifyPhoneFromRequest(request);
  const claimPhone = normalizePhone10(claim.customerPhone);
  if (verifyPhone && claimPhone && verifyPhone === claimPhone) {
    return { authorized: true, actor: 'POSSESSION', hasAnyCredentials: true };
  }

  const custSession = getVerifiedCustomerSession(request);
  if (!custSession) {
    return {
      authorized: false,
      actor: null,
      hasAnyCredentials: Boolean(claimToken || verifyPhone),
    };
  }

  const normalizedClaimId = claim.claimId.trim().toUpperCase();
  if (
    Array.isArray(custSession.claimIds) &&
    custSession.claimIds.some((id) => id.trim().toUpperCase() === normalizedClaimId)
  ) {
    return { authorized: true, actor: 'CUSTOMER_CLAIM', hasAnyCredentials: true };
  }

  if (
    claim.orderId &&
    Array.isArray(custSession.orderIds) &&
    custSession.orderIds.some((id) => id.trim().toUpperCase() === claim.orderId!.trim().toUpperCase())
  ) {
    return { authorized: true, actor: 'CUSTOMER_ORDER', hasAnyCredentials: true };
  }

  if (custSession.phone && claimPhone && normalizePhone10(custSession.phone) === claimPhone) {
    return { authorized: true, actor: 'CUSTOMER_AUTH', hasAnyCredentials: true };
  }

  if (
    custSession.email &&
    claim.customerEmail &&
    custSession.email.trim().toLowerCase() === claim.customerEmail.trim().toLowerCase()
  ) {
    return { authorized: true, actor: 'CUSTOMER_AUTH', hasAnyCredentials: true };
  }

  return { authorized: false, actor: null, hasAnyCredentials: true };
}

export async function verifySupabaseCustomerAccessToken(accessToken: string): Promise<{
  valid: boolean;
  sub?: string;
  email?: string;
  phone?: string;
}> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anonKey || !accessToken) {
    return { valid: false };
  }

  try {
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(accessToken);
    if (error || !data?.user) {
      return { valid: false };
    }
    const user = data.user;
    const rawPhone =
      user.phone ||
      (typeof user.user_metadata?.phone === 'string' ? user.user_metadata.phone : '') ||
      '';
    return {
      valid: true,
      sub: user.id,
      email: user.email?.toLowerCase(),
      phone: normalizePhone10(rawPhone) || undefined,
    };
  } catch {
    return { valid: false };
  }
}
