import { NextRequest, NextResponse } from 'next/server';
import { verifyAndCheckAdminPassword } from '@/lib/adminAuth';
import {
  verifyStaffCredentials,
  createStaffSession,
  staffSessionCookie,
  hasManagerOrAdminSession,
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
  const session = hasManagerOrAdminSession(request);
  if (!session.authorized) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    staffId: session.staffId || null,
    staffCode: session.staffCode || 'MANAGER',
    staffName: session.staffName || 'Main Manager',
    role: session.role || 'MANAGER',
    canHandleOrders: true,
    canHandleWarranty: true,
  });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const rateKey = `manager-login:${clientIp}`;
  const preLimit = await checkRateLimit(rateKey, 5, 15 * 60 * 1000, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  try {
    const body = await request.json().catch(() => null);
    const identifier = typeof body?.identifier === 'string' ? body.identifier.trim().slice(0, 128) : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const pin = typeof body?.pin === 'string' ? body.pin : '';
    const managerName =
      typeof body?.managerName === 'string' && body.managerName.trim()
        ? body.managerName.trim().slice(0, 80)
        : 'Main Manager';

    if (password.length > MAX_PASSWORD_LENGTH || pin.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Password exceeds maximum allowed length.' }, { status: 400 });
    }

    // 1. Staff Manager Account login (Code/Phone + Password)
    if (identifier && password) {
      const check = await verifyStaffCredentials(identifier, password);
      if (!check.ok || !check.staff) {
        const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
        if (fail.attempts >= 5) return rateLimitErrorResponse(fail.retryAfterSeconds);
        return NextResponse.json({ error: check.error || 'Invalid Manager credentials.' }, { status: 401 });
      }

      if (check.staff.role !== 'MANAGER') {
        return NextResponse.json(
          { error: 'Access denied: Only MANAGER accounts can access the Main Manager Command Center.' },
          { status: 403 }
        );
      }

      await clearRateLimit(rateKey, true);

      const token = createStaffSession(check.staff.name, {
        staffId: check.staff.id,
        staffCode: check.staff.staffCode,
        role: 'MANAGER',
        canHandleOrders: true,
        canHandleWarranty: true,
      });

      const response = NextResponse.json({
        success: true,
        staffId: check.staff.id,
        staffCode: check.staff.staffCode,
        staffName: check.staff.name,
        role: 'MANAGER',
        canHandleOrders: true,
        canHandleWarranty: true,
        token,
      });
      response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
      return response;
    }

    // 2. Owner Master Passkey fallback
    const secretToVerify = pin || password;
    if (!secretToVerify) {
      return NextResponse.json({ error: 'Please enter Manager ID & Password or Master Passkey.' }, { status: 400 });
    }

    const adminCheck = await verifyAndCheckAdminPassword(secretToVerify);
    if (!adminCheck.isValid) {
      const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
      if (fail.attempts >= 5) return rateLimitErrorResponse(fail.retryAfterSeconds);
      return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
    }

    await clearRateLimit(rateKey, true);

    const token = createStaffSession(managerName, {
      staffCode: 'ADMIN-MGR',
      role: 'MANAGER',
      canHandleOrders: true,
      canHandleWarranty: true,
    });

    const response = NextResponse.json({
      success: true,
      staffId: null,
      staffCode: 'ADMIN-MGR',
      staffName: managerName,
      role: 'MANAGER',
      canHandleOrders: true,
      canHandleWarranty: true,
      token,
    });
    response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
    return response;
  } catch (error) {
    console.error('Manager auth error:', error);
    return NextResponse.json({ error: 'Authentication failed.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const token = extractStaffTokenFromRequest(request);
  await revokeStaffSessionToken(token);
  await writeAuditLog({
    actorRole: 'MANAGER',
    actorId: 'MANAGER_LOGOUT',
    actorName: 'Manager Desk',
    action: 'MANAGER_LOGOUT',
    entityType: 'AUTH_SESSION',
    entityId: 'MANAGER',
    details: { ip: getClientIp(request) },
  }).catch(() => {});

  const response = NextResponse.json({ success: true });
  response.cookies.set(staffSessionCookie.name, '', {
    ...staffSessionCookie.options,
    maxAge: 0,
  });
  return response;
}
