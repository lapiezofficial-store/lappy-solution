import { randomBytes } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  adminSessionCookie,
  createAdminSession,
  isAdminConfigured,
  verifyAndCheckAdminPassword,
  migrateAdminPassword,
  syncAdminRevocationState,
} from '@/lib/adminAuth';
import { writeAuditLog } from '@/lib/rbac';
import {
  isDeviceApproved,
  registerPendingDevice,
  approveDevice,
  verifyOwnerPin,
  verifyAndConsumeEmergencyKey,
  DEVICE_AUTH_COOKIE,
  syncDevicesFromDb,
} from '@/lib/deviceSecurity';
import {
  MAX_PASSWORD_LENGTH,
  getClientIp,
  isSameOriginRequest,
  csrfForbiddenResponse,
  checkRateLimit,
  recordRateLimitFailure,
  clearRateLimit,
  rateLimitErrorResponse,
  createPendingDeviceCookieValue,
  pendingDeviceCookie,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: 'Admin authentication is not configured on the server.' },
      { status: 503 }
    );
  }

  const clientIp = getClientIp(request);
  const rateLimitKey = `admin-login:${clientIp}`;

  // Enforce server-side rate limit BEFORE any password or emergency key check
  const preLimit = await checkRateLimit(rateLimitKey, MAX_ATTEMPTS, WINDOW_MS, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  const body = await request.json().catch(() => null);
  const password = body && typeof body.password === 'string' ? body.password : '';
  const deviceId = body && typeof body.deviceId === 'string' ? body.deviceId.trim().slice(0, 128) : '';
  const deviceInfo =
    body && typeof body.deviceInfo === 'string'
      ? body.deviceInfo.trim().slice(0, 200)
      : 'Web Browser';
  const ownerPin = body && typeof body.ownerPin === 'string' ? body.ownerPin : '';

  if (!password || password.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: 'Invalid credentials.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  await Promise.all([syncDevicesFromDb(true), syncAdminRevocationState(true)]);

  // 1. Check if submitted password is an Emergency Master Key (Max 2 Uses Each)
  const emergencyCheck = verifyAndConsumeEmergencyKey(password, deviceId, clientIp);
  if (emergencyCheck.success && emergencyCheck.token) {
    await clearRateLimit(rateLimitKey, true);
    const sessionToken = createAdminSession();
    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: deviceId || 'EMERGENCY_KEY',
      actorName: 'Admin Recovery',
      action: 'ADMIN_EMERGENCY_LOGIN',
      entityType: 'AUTH_SESSION',
      entityId: deviceId || 'UNKNOWN_DEVICE',
      details: { ip: clientIp },
    }).catch(() => {});
    const response = NextResponse.json({
      success: true,
      token: sessionToken,
      deviceApproved: true,
      isEmergencyMaster: true,
      message: 'Emergency Master Passkey accepted.',
    });
    response.cookies.set(adminSessionCookie.name, sessionToken, adminSessionCookie.options);
    response.cookies.set(DEVICE_AUTH_COOKIE.name, emergencyCheck.token, DEVICE_AUTH_COOKIE.options);
    return response;
  }

  if (emergencyCheck.error && password.toUpperCase().startsWith('LPZ-OWNER')) {
    const fail = await recordRateLimitFailure(rateLimitKey, WINDOW_MS, true);
    if (fail.attempts >= MAX_ATTEMPTS) {
      return rateLimitErrorResponse(fail.retryAfterSeconds);
    }
    return NextResponse.json(
      { error: 'Invalid or expired passkey.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // 2. Verify standard admin password (exact match, no trim, no remaining attempts leak)
  const verification = await verifyAndCheckAdminPassword(password);

  if (!verification.isValid) {
    const fail = await recordRateLimitFailure(rateLimitKey, WINDOW_MS, true);
    if (fail.attempts >= MAX_ATTEMPTS) {
      return rateLimitErrorResponse(fail.retryAfterSeconds);
    }
    return NextResponse.json(
      { error: 'Invalid credentials.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  await clearRateLimit(rateLimitKey, true);

  if (verification.needsMigration) {
    migrateAdminPassword(password).catch((err) => {
      console.warn('Auto-migration note:', err);
    });
  }

  // 3. Check 256-bit Device Verification & Approval
  const deviceCookie = request.cookies.get(DEVICE_AUTH_COOKIE.name)?.value || null;
  const isApproved = deviceId ? isDeviceApproved(deviceId, deviceCookie) : false;

  if (isApproved) {
    const sessionToken = createAdminSession();
    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: deviceId || 'ADMIN',
      actorName: 'Admin Console',
      action: 'ADMIN_LOGIN',
      entityType: 'AUTH_SESSION',
      entityId: deviceId || 'APPROVED_DEVICE',
      details: { ip: clientIp },
    }).catch(() => {});
    const response = NextResponse.json({
      success: true,
      token: sessionToken,
      deviceApproved: true,
    });
    response.cookies.set(adminSessionCookie.name, sessionToken, adminSessionCookie.options);
    return response;
  }

  // Case 2: Owner Master PIN provided directly on login
  if (ownerPin) {
    if (ownerPin.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Invalid PIN.' }, { status: 400 });
    }
    const pinRateKey = `device-pin:${clientIp}`;
    const pinPreLimit = await checkRateLimit(pinRateKey, MAX_ATTEMPTS, WINDOW_MS, true);
    if (pinPreLimit.isBlocked) {
      return rateLimitErrorResponse(pinPreLimit.retryAfterSeconds);
    }

    const pinCheck = verifyOwnerPin(ownerPin);
    if (pinCheck.isValid) {
      await clearRateLimit(pinRateKey, true);
      const { token } = approveDevice({
        deviceId: deviceId || `dev_${randomBytes(12).toString('hex')}`,
        deviceInfo,
        ip: clientIp,
        approvedBy: `${pinCheck.ownerName} PIN Verification`,
      });

      const sessionToken = createAdminSession();
      const response = NextResponse.json({
        success: true,
        token: sessionToken,
        deviceApproved: true,
      });
      response.cookies.set(adminSessionCookie.name, sessionToken, adminSessionCookie.options);
      response.cookies.set(DEVICE_AUTH_COOKIE.name, token, DEVICE_AUTH_COOKIE.options);
      return response;
    }

    const pinFail = await recordRateLimitFailure(pinRateKey, WINDOW_MS, true);
    if (pinFail.attempts >= MAX_ATTEMPTS) {
      return rateLimitErrorResponse(pinFail.retryAfterSeconds);
    }
    return NextResponse.json({ error: 'Incorrect Owner Master PIN.' }, { status: 403 });
  }

  // Case 3: Unapproved device -> Issue signed pending-device cookie + require Owner/2FA approval
  const effectiveDeviceId = deviceId || `dev_${randomBytes(12).toString('hex')}`;
  const { deviceCode } = registerPendingDevice({
    deviceId: effectiveDeviceId,
    deviceInfo,
    ip: clientIp,
  });

  try {
    const { prisma } = await import('@/lib/prisma');
    await prisma.notification
      .create({
        data: {
          recipient: 'ADMIN_ONLY',
          type: 'SYSTEM',
          title: 'New Device Login Approval Requested',
          message: `Device Code ${deviceCode} (${deviceInfo}) at IP ${clientIp} requires Owner approval.`,
          link: '/admin?tab=security',
          metadataJson: JSON.stringify({
            adminOnly: true,
            category: 'DEVICE_SECURITY',
            deviceCode,
          }),
        },
      })
      .catch(() => null);
  } catch {}

  const response = NextResponse.json({
    requiresDeviceApproval: true,
    deviceId: effectiveDeviceId,
    deviceCode,
    deviceInfo,
    ip: clientIp,
    message: 'Password verified. Device approval required from Store Owner.',
  });
  response.cookies.set(
    pendingDeviceCookie.name,
    createPendingDeviceCookieValue(effectiveDeviceId),
    pendingDeviceCookie.options
  );
  return response;
}
