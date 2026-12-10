import { NextRequest, NextResponse } from 'next/server';
import {
  adminSessionCookie,
  hasAdminSession,
  revokeAllAdminSessionsBefore,
} from '@/lib/adminAuth';
import { writeAuditLog } from '@/lib/rbac';
import { listAllDevices, approveDevice, revokeDevice, removeDevice, getEmergencyKeysSummary, syncDevicesFromDb } from '@/lib/deviceSecurity';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized. Admin session required.' }, { status: 401 });
  }

  await syncDevicesFromDb(true);
  const data = listAllDevices();
  const emergencyKeys = getEmergencyKeysSummary();
  return NextResponse.json({ ...data, emergencyKeys });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized. Admin session required.' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const { action, deviceId, deviceName } = body;

  if (!deviceId) {
    return NextResponse.json({ error: 'Device ID is required.' }, { status: 400 });
  }

  await syncDevicesFromDb(true);

  if (action === 'approve') {
    const { token, device } = approveDevice({
      deviceId,
      deviceName,
      approvedBy: 'Admin Console (Owner Verified)',
    });
    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: 'ADMIN',
      actorName: 'Admin Console',
      action: 'ADMIN_DEVICE_APPROVED',
      entityType: 'DEVICE',
      entityId: deviceId,
      details: { deviceName: deviceName || null },
    }).catch(() => {});
    return NextResponse.json({ success: true, message: 'Device approved successfully.', token, device });
  }

  if (action === 'revoke') {
    revokeDevice(deviceId);
    await revokeAllAdminSessionsBefore(Date.now());
    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: 'ADMIN',
      actorName: 'Admin Console',
      action: 'ADMIN_DEVICE_REVOKED',
      entityType: 'DEVICE',
      entityId: deviceId,
    }).catch(() => {});
    const res = NextResponse.json({ success: true, message: 'Device authorization revoked and active sessions invalidated.' });
    res.cookies.set(adminSessionCookie.name, '', { ...adminSessionCookie.options, maxAge: 0 });
    return res;
  }

  if (action === 'remove') {
    removeDevice(deviceId);
    await revokeAllAdminSessionsBefore(Date.now());
    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: 'ADMIN',
      actorName: 'Admin Console',
      action: 'ADMIN_DEVICE_REMOVED',
      entityType: 'DEVICE',
      entityId: deviceId,
    }).catch(() => {});
    const res = NextResponse.json({ success: true, message: 'Device deleted from registry.' });
    res.cookies.set(adminSessionCookie.name, '', { ...adminSessionCookie.options, maxAge: 0 });
    return res;
  }

  return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
}

