import { NextRequest, NextResponse } from 'next/server';
import {
  adminSessionCookie,
  extractAdminSessionTokenFromRequest,
  revokeAdminSessionToken,
} from '@/lib/adminAuth';
import { writeAuditLog } from '@/lib/rbac';
import { getClientIp, pendingDeviceCookie } from '@/lib/security';

export async function POST(request: NextRequest) {
  const token = extractAdminSessionTokenFromRequest(request);
  await revokeAdminSessionToken(token);
  await writeAuditLog({
    actorRole: 'ADMIN',
    actorId: 'ADMIN',
    actorName: 'Admin Session',
    action: 'ADMIN_LOGOUT',
    entityType: 'AUTH_SESSION',
    entityId: 'ADMIN',
    details: { ip: getClientIp(request) },
  }).catch(() => {});

  const response = NextResponse.json({ success: true });
  response.cookies.set(adminSessionCookie.name, '', { ...adminSessionCookie.options, maxAge: 0 });
  response.cookies.set(pendingDeviceCookie.name, '', { ...pendingDeviceCookie.options, maxAge: 0 });
  return response;
}
