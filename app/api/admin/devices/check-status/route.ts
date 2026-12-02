import { NextRequest, NextResponse } from 'next/server';
import {
  isDeviceApproved,
  getApprovedDeviceTokenIfActive,
  DEVICE_AUTH_COOKIE,
  syncDevicesFromDb,
} from '@/lib/deviceSecurity';
import { createAdminSession, adminSessionCookie } from '@/lib/adminAuth';
import { verifyPendingDeviceCookie, pendingDeviceCookie } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const deviceId = request.nextUrl.searchParams.get('deviceId')?.trim().slice(0, 128) || '';
  if (!deviceId) {
    return NextResponse.json({ approved: false, error: 'DeviceId required' }, { status: 400 });
  }

  await syncDevicesFromDb(true);

  const deviceCookie = request.cookies.get(DEVICE_AUTH_COOKIE.name)?.value || null;
  const hasSignedDeviceCookie = isDeviceApproved(deviceId, deviceCookie);

  // Only allow newly approved devices to obtain an admin session if they hold the signed Step-1 pending cookie
  let approvedToken: string | null = null;
  if (!hasSignedDeviceCookie) {
    if (!verifyPendingDeviceCookie(request, deviceId)) {
      return NextResponse.json({ approved: false }, { status: 200 });
    }
    approvedToken = getApprovedDeviceTokenIfActive(deviceId);
    if (!approvedToken) {
      return NextResponse.json({ approved: false }, { status: 200 });
    }
  }

  const sessionToken = createAdminSession();
  const response = NextResponse.json({
    approved: true,
    token: sessionToken,
    message: 'Device has been approved by Store Owner!',
  });

  if (approvedToken) {
    response.cookies.set(DEVICE_AUTH_COOKIE.name, approvedToken, DEVICE_AUTH_COOKIE.options);
    response.cookies.set(pendingDeviceCookie.name, '', { ...pendingDeviceCookie.options, maxAge: 0 });
  }
  response.cookies.set(adminSessionCookie.name, sessionToken, adminSessionCookie.options);

  return response;
}
