import { NextRequest, NextResponse } from 'next/server';
import { verifyAndApproveWithPin, DEVICE_AUTH_COOKIE, syncDevicesFromDb } from '@/lib/deviceSecurity';
import { createAdminSession, adminSessionCookie, hasAdminSession } from '@/lib/adminAuth';
import {
  MAX_PASSWORD_LENGTH,
  getClientIp,
  isSameOriginRequest,
  csrfForbiddenResponse,
  checkRateLimit,
  recordRateLimitFailure,
  clearRateLimit,
  rateLimitErrorResponse,
  verifyPendingDeviceCookie,
  pendingDeviceCookie,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const rateKey = `device-pin:${clientIp}`;

  const preLimit = await checkRateLimit(rateKey, 5, 15 * 60 * 1000, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  const body = await request.json().catch(() => ({}));
  const deviceId = typeof body?.deviceId === 'string' ? body.deviceId.trim().slice(0, 128) : '';
  const pin = typeof body?.pin === 'string' ? body.pin : '';
  const deviceInfo = typeof body?.deviceInfo === 'string' ? body.deviceInfo.trim().slice(0, 200) : 'Web Browser';

  if (!deviceId || !pin || pin.length > MAX_PASSWORD_LENGTH) {
    return NextResponse.json({ error: 'Device ID and valid PIN are required.' }, { status: 400 });
  }

  // Must either already have admin session OR hold valid signed pending-device cookie from Step 1 password login
  if (!hasAdminSession(request) && !verifyPendingDeviceCookie(request, deviceId)) {
    return NextResponse.json(
      { error: 'Please complete password authentication first.' },
      { status: 401 }
    );
  }

  await syncDevicesFromDb(true);

  const result = verifyAndApproveWithPin({
    deviceId,
    pin,
    deviceInfo,
    ip: clientIp,
  });

  if (!result.success || !result.token) {
    const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
    if (fail.attempts >= 5) {
      return rateLimitErrorResponse(fail.retryAfterSeconds);
    }
    return NextResponse.json({ error: 'Invalid Owner Master PIN or Emergency Key.' }, { status: 403 });
  }

  await clearRateLimit(rateKey, true);

  const sessionToken = createAdminSession();
  const response = NextResponse.json({
    success: true,
    message: 'Device authorized and unlocked successfully!',
    token: sessionToken,
  });

  response.cookies.set(DEVICE_AUTH_COOKIE.name, result.token, DEVICE_AUTH_COOKIE.options);
  response.cookies.set(adminSessionCookie.name, sessionToken, adminSessionCookie.options);
  response.cookies.set(pendingDeviceCookie.name, '', { ...pendingDeviceCookie.options, maxAge: 0 });

  return response;
}
