import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  resolveAuthenticatedActor,
  normalizeRole,
  resolvePermissions,
  writeAuditLog,
} from '@/lib/rbac';
import {
  adminSessionCookie,
  createAdminSession,
  extractAdminSessionTokenFromRequest,
  revokeAdminSessionToken,
  syncAdminRevocationState,
  verifyAndCheckAdminPassword,
} from '@/lib/adminAuth';
import {
  createStaffSession,
  extractStaffTokenFromRequest,
  revokeStaffSessionToken,
  staffSessionCookie,
  syncStaffRevocationState,
  verifyStaffCredentials,
} from '@/lib/staffAuth';
import {
  checkRateLimit,
  clearRateLimit,
  csrfForbiddenResponse,
  getClientIp,
  isSameOriginRequest,
  MAX_PASSWORD_LENGTH,
  rateLimitErrorResponse,
  recordRateLimitFailure,
  riderSessionCookie,
  signRiderToken,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function redirectForRole(role: 'ADMIN' | 'MANAGER' | 'STAFF' | 'RIDER'): string {
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'MANAGER':
      return '/manager';
    case 'STAFF':
      return '/staff';
    case 'RIDER':
      return '/rider';
  }
}

export async function GET(request: NextRequest) {
  await Promise.all([syncAdminRevocationState(), syncStaffRevocationState()]);
  const actor = await resolveAuthenticatedActor(request);
  if (!actor) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    role: actor.role,
    actorId: actor.actorId,
    actorCode: actor.actorCode,
    actorName: actor.actorName,
    permissions: actor.permissions,
    assignedStore: actor.assignedStore,
    redirectTo: redirectForRole(actor.role),
  });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const rateKey = `ops-login:${clientIp}`;
  const preLimit = await checkRateLimit(rateKey, 8, 15 * 60 * 1000, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  try {
    const body = await request.json().catch(() => null);
    const identifier =
      typeof body?.identifier === 'string' ? body.identifier.trim().slice(0, 128) : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!password || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Valid password is required.' }, { status: 400 });
    }

    // 1. Check Admin login if identifier is empty or matches "admin" / admin email
    if (!identifier || identifier.toLowerCase() === 'admin') {
      const adminCheck = await verifyAndCheckAdminPassword(password);
      if (adminCheck.isValid) {
        await clearRateLimit(rateKey, true);
        const token = createAdminSession();
        await writeAuditLog({
          actorRole: 'ADMIN',
          actorId: 'ADMIN',
          actorName: 'Admin',
          action: 'ROLE_LOGIN',
          entityType: 'SESSION',
          entityId: 'ADMIN',
        });
        const response = NextResponse.json({
          success: true,
          role: 'ADMIN',
          actorName: 'Admin',
          redirectTo: '/admin',
          token,
        });
        response.cookies.set(adminSessionCookie.name, token, adminSessionCookie.options);
        return response;
      }
    }

    if (identifier) {
      // 2. Check Manager / Staff user
      const staffCheck = await verifyStaffCredentials(identifier, password);
      if (staffCheck.ok && staffCheck.staff) {
        await clearRateLimit(rateKey, true);
        const role = normalizeRole(staffCheck.staff.role);
        const token = createStaffSession(staffCheck.staff.name, {
          staffId: staffCheck.staff.id,
          staffCode: staffCheck.staff.staffCode,
          role,
          canHandleOrders: staffCheck.staff.canHandleOrders,
          canHandleWarranty: staffCheck.staff.canHandleWarranty,
        });
        await writeAuditLog({
          actorRole: role,
          actorId: staffCheck.staff.id,
          actorName: staffCheck.staff.name,
          action: 'ROLE_LOGIN',
          entityType: 'SESSION',
          entityId: staffCheck.staff.id,
        });
        const response = NextResponse.json({
          success: true,
          role,
          actorId: staffCheck.staff.id,
          actorCode: staffCheck.staff.staffCode,
          actorName: staffCheck.staff.name,
          permissions: resolvePermissions(role, null, {
            canHandleOrders: staffCheck.staff.canHandleOrders,
            canHandleWarranty: staffCheck.staff.canHandleWarranty,
          }),
          redirectTo: redirectForRole(role),
          token,
        });
        response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
        return response;
      }

      // 3. Check Rider user
      const digitsOnly = identifier.replace(/\D/g, '');
      const clean10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
      const rider = await prisma.rider.findFirst({
        where: {
          OR: [
            { riderCode: identifier.toUpperCase() },
            ...(clean10
              ? [{ phone: clean10 }, { phone: `0${clean10}` }, { phone: `+91${clean10}` }, { phone: `91${clean10}` }]
              : []),
            { phone: identifier },
          ],
        },
      });

      const riderPassOk =
        rider &&
        ((await bcrypt.compare(password, rider.password)) ||
          (password !== password.trim() && (await bcrypt.compare(password.trim(), rider.password))));

      if (rider && riderPassOk) {
        if (rider.approvalStatus === 'PENDING') {
          return NextResponse.json(
            {
              error: 'Your rider application is pending Showroom Manager or Admin approval.',
              status: 'PENDING',
              riderCode: rider.riderCode,
            },
            { status: 403 }
          );
        }
        if (rider.approvalStatus === 'REJECTED') {
          return NextResponse.json(
            { error: `Your registration was rejected: ${rider.rejectionReason || 'Contact showroom.'}` },
            { status: 403 }
          );
        }
        if (rider.isBlocked) {
          return NextResponse.json(
            { error: `Your rider account is blocked. ${rider.blockReason || ''}`.trim() },
            { status: 403 }
          );
        }
        await clearRateLimit(rateKey, true);
        const token = signRiderToken({ id: rider.id, phone: rider.phone });
        await writeAuditLog({
          actorRole: 'RIDER',
          actorId: rider.id,
          actorName: rider.name,
          action: 'ROLE_LOGIN',
          entityType: 'SESSION',
          entityId: rider.id,
        });
        const response = NextResponse.json({
          success: true,
          role: 'RIDER',
          actorId: rider.id,
          actorCode: rider.riderCode || 'RIDER',
          actorName: rider.name,
          rider: {
            id: rider.id,
            riderCode: rider.riderCode,
            name: rider.name,
            phone: rider.phone,
            vehicleType: rider.vehicleType,
            vehicleNumber: rider.vehicleNumber,
            isOnline: rider.isOnline,
          },
          redirectTo: '/rider',
          token,
        });
        response.cookies.set(riderSessionCookie.name, token, riderSessionCookie.options);
        return response;
      }
    }

    const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
    if (fail.attempts >= 8) return rateLimitErrorResponse(fail.retryAfterSeconds);
    return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
  } catch {
    return NextResponse.json({ error: 'Sign in failed.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const adminTok = extractAdminSessionTokenFromRequest(request);
  const staffTok = extractStaffTokenFromRequest(request);
  await Promise.all([
    revokeAdminSessionToken(adminTok),
    revokeStaffSessionToken(staffTok),
  ]);
  await writeAuditLog({
    actorRole: 'OPS_LOGOUT',
    actorId: 'OPS_SESSION',
    actorName: 'Unified Ops Logout',
    action: 'OPS_SESSION_LOGOUT',
    entityType: 'AUTH_SESSION',
    entityId: 'OPS',
    details: { ip: getClientIp(request) },
  }).catch(() => {});

  const response = NextResponse.json({ success: true });
  response.cookies.set(adminSessionCookie.name, '', { ...adminSessionCookie.options, maxAge: 0 });
  response.cookies.set(staffSessionCookie.name, '', { ...staffSessionCookie.options, maxAge: 0 });
  response.cookies.set(riderSessionCookie.name, '', { ...riderSessionCookie.options, maxAge: 0 });
  return response;
}
