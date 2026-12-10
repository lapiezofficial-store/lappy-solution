import { NextRequest, NextResponse } from 'next/server';
import {
  verifyStaffPin,
  verifyStaffCredentials,
  createStaffSession,
  staffSessionCookie,
  hasStaffOrAdminSession,
  syncStaffRevocationState,
  extractStaffTokenFromRequest,
  revokeStaffSessionToken,
} from '@/lib/staffAuth';
import { writeAuditLog } from '@/lib/rbac';
import {
  MAX_PASSWORD_LENGTH,
  getClientIp,
  isSameOriginRequest,
  csrfForbiddenResponse,
  checkRateLimit,
  recordRateLimitFailure,
  clearRateLimit,
  rateLimitErrorResponse,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  await syncStaffRevocationState();
  const session = hasStaffOrAdminSession(request);
  if (!session.authorized) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    staffId: session.staffId || null,
    staffCode: session.staffCode || 'COUNTER',
    staffName: session.staffName || 'Staff Member',
    role: session.role || 'COUNTER',
    canHandleOrders: session.canHandleOrders ?? true,
    canHandleWarranty: session.canHandleWarranty ?? true,
  });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const rateKey = `staff-login:${clientIp}`;
  const preLimit = await checkRateLimit(rateKey, 6, 15 * 60 * 1000, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  try {
    const body = await request.json().catch(() => null);
    const identifier = typeof body?.identifier === 'string' ? body.identifier.trim().slice(0, 128) : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Password is too long.' }, { status: 400 });
    }

    // 1. Individual Staff ID / Phone + Password login
    if (identifier && password) {
      const check = await verifyStaffCredentials(identifier, password);
      if (!check.ok || !check.staff) {
        const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
        if (fail.attempts >= 6) return rateLimitErrorResponse(fail.retryAfterSeconds);
        return NextResponse.json({ error: check.error || 'Invalid Staff ID or Password.' }, { status: 401 });
      }

      await clearRateLimit(rateKey, true);

      const token = createStaffSession(check.staff.name, {
        staffId: check.staff.id,
        staffCode: check.staff.staffCode,
        role: check.staff.role,
        canHandleOrders: check.staff.canHandleOrders,
        canHandleWarranty: check.staff.canHandleWarranty,
      });

      const response = NextResponse.json({
        success: true,
        staffId: check.staff.id,
        staffCode: check.staff.staffCode,
        staffName: check.staff.name,
        role: check.staff.role,
        canHandleOrders: check.staff.canHandleOrders,
        canHandleWarranty: check.staff.canHandleWarranty,
        token,
      });
      response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
      return response;
    }

    // 2. Fallback Counter PIN login
    const pin = typeof body?.pin === 'string' ? body.pin : '';
    const staffName =
      typeof body?.staffName === 'string' && body.staffName.trim()
        ? body.staffName.trim().slice(0, 80)
        : 'Counter Staff';

    if (!pin || pin.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Please enter Staff ID/Phone & Password or Counter PIN.' }, { status: 400 });
    }

    const isValid = await verifyStaffPin(pin);
    if (!isValid) {
      const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
      if (fail.attempts >= 6) return rateLimitErrorResponse(fail.retryAfterSeconds);
      return NextResponse.json({ error: 'Invalid staff credentials.' }, { status: 401 });
    }

    await clearRateLimit(rateKey, true);

    const token = createStaffSession(staffName, {
      staffCode: 'PIN-DESK',
      role: 'COUNTER',
      canHandleOrders: true,
      canHandleWarranty: true,
    });
    const response = NextResponse.json({
      success: true,
      staffCode: 'PIN-DESK',
      staffName,
      role: 'COUNTER',
      canHandleOrders: true,
      canHandleWarranty: true,
      token,
    });

    response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
    return response;
  } catch (error) {
    console.error('Staff login error:', error);
    return NextResponse.json({ error: 'Staff authentication failed.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const token = extractStaffTokenFromRequest(request);
  await revokeStaffSessionToken(token);
  await writeAuditLog({
    actorRole: 'STAFF',
    actorId: 'STAFF_LOGOUT',
    actorName: 'Staff Desk',
    action: 'STAFF_LOGOUT',
    entityType: 'AUTH_SESSION',
    entityId: 'STAFF',
    details: { ip: getClientIp(request) },
  }).catch(() => {});

  const response = NextResponse.json({ success: true });
  response.cookies.set(staffSessionCookie.name, '', {
    ...staffSessionCookie.options,
    maxAge: 0,
  });
  return response;
}
