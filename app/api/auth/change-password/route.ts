import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  hasAdminSession,
  verifyAdminPassword,
  validatePasswordPolicy,
  adminSessionCookie,
  createAdminSession,
  hashPassword,
  revokeAllAdminSessionsBefore,
  setRuntimeAdminPassword,
} from '@/lib/adminAuth';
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
import { saveVaultEntries } from '@/lib/credentialVault';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const isAuthed = hasAdminSession(request);
    const clientIp = getClientIp(request);
    const rateKey = `change-pw:${clientIp}`;

    const preLimit = await checkRateLimit(rateKey, 5, 15 * 60 * 1000, true);
    if (preLimit.isBlocked) {
      return rateLimitErrorResponse(preLimit.retryAfterSeconds);
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body.newPassword !== 'string') {
      return NextResponse.json({ error: 'New password is required.' }, { status: 400 });
    }

    const { currentPassword, newPassword } = body;

    if (
      (typeof currentPassword === 'string' && currentPassword.length > MAX_PASSWORD_LENGTH) ||
      newPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return NextResponse.json({ error: 'Password exceeds maximum allowed length.' }, { status: 400 });
    }

    if (!isAuthed) {
      if (typeof currentPassword !== 'string' || !(await verifyAdminPassword(currentPassword))) {
        const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
        if (fail.attempts >= 5) return rateLimitErrorResponse(fail.retryAfterSeconds);
        return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
      }
    } else if (typeof currentPassword === 'string' && currentPassword.length > 0) {
      const isValidCurrent = await verifyAdminPassword(currentPassword);
      if (!isValidCurrent) {
        const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
        if (fail.attempts >= 5) return rateLimitErrorResponse(fail.retryAfterSeconds);
        return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
      }
    }

    await clearRateLimit(rateKey, true);

    const policy = validatePasswordPolicy(newPassword);
    if (!policy.isValid) {
      return NextResponse.json({ error: policy.error }, { status: 400 });
    }

    const hashedPassword = await hashPassword(newPassword);

    try {
      await prisma.siteSettings.upsert({
        where: { id: 'default' },
        update: { adminPassword: hashedPassword },
        create: { id: 'default', adminPassword: hashedPassword },
      });
    } catch (dbErr) {
      console.warn('DB note when saving admin password in SiteSettings:', dbErr);
    }

    setRuntimeAdminPassword(hashedPassword);
    await saveVaultEntries({ adminPassword: newPassword }).catch(() => {});

    const cutoffTs = Date.now();
    await revokeAllAdminSessionsBefore(cutoffTs);
    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: 'ADMIN',
      actorName: 'Admin Session',
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'AUTH_SESSION',
      entityId: 'ADMIN',
      details: { ip: clientIp, sessionsRevokedBefore: cutoffTs },
    }).catch(() => {});

    const response = NextResponse.json({
      success: true,
      message: 'Admin password updated successfully! (8-14 characters mixed policy enforced)',
    });

    response.cookies.set(
      adminSessionCookie.name,
      createAdminSession(cutoffTs + 1),
      adminSessionCookie.options
    );
    return response;
  } catch (error) {
    console.error('Error in change-password route:', error);
    return NextResponse.json({ error: 'Failed to update password.' }, { status: 500 });
  }
}
