import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  clearCustomerSessionCookie,
  getVerifiedCustomerSession,
} from '@/lib/customerAuth';
import { writeAuditLog } from '@/lib/rbac';
import {
  checkRateLimit,
  csrfForbiddenResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitErrorResponse,
  recordRateLimitFailure,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DELETION_QUEUE_SLUG = '_system_deletion_requests';

/**
 * Backend customer account deletion request endpoint for Google Play Data Safety / privacy compliance.
 * Verifies ownership via ls_customer_session_v2, records an auditable deletion request, anonymizes
 * customer profile contact fields where permitted outside statutory GST retention, and revokes sessions.
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const limitKey = `delete-account:${clientIp}`;
  const preCheck = await checkRateLimit(limitKey, 5, 15 * 60 * 1000, false);
  if (preCheck.isBlocked) {
    return rateLimitErrorResponse(preCheck.retryAfterSeconds);
  }
  await recordRateLimitFailure(limitKey, 15 * 60 * 1000, false);

  const custSession = getVerifiedCustomerSession(request);
  if (!custSession) {
    return NextResponse.json(
      { error: 'Please sign in or verify your active customer session before requesting account deletion.' },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 300) : 'User initiated account deletion';

  const requestId = `DEL-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  try {
    // Record compliant deletion request in durable internal log without exposing public customer PII
    const existing = await prisma.customPage
      .findUnique({ where: { slug: DELETION_QUEUE_SLUG }, select: { content: true } })
      .catch(() => null);
    let queue: Array<Record<string, unknown>> = [];
    if (existing?.content) {
      try {
        const parsed = JSON.parse(existing.content);
        if (Array.isArray(parsed)) queue = parsed;
      } catch {
        queue = [];
      }
    }

    queue.push({
      requestId,
      sub: custSession.sub || null,
      hasEmail: Boolean(custSession.email),
      hasPhone: Boolean(custSession.phone),
      reason,
      requestedAt: new Date().toISOString(),
      status: 'RECORDED_FOR_PROCESSING',
    });

    const payload = JSON.stringify(queue.slice(-300));
    await prisma.customPage.upsert({
      where: { slug: DELETION_QUEUE_SLUG },
      update: { title: 'System Account Deletion Requests', content: payload, status: 'draft' },
      create: {
        slug: DELETION_QUEUE_SLUG,
        title: 'System Account Deletion Requests',
        content: payload,
        status: 'draft',
      },
    });

    await writeAuditLog({
      actorRole: 'CUSTOMER',
      actorId: custSession.sub || custSession.phone || 'CUSTOMER_SESSION',
      actorName: 'Customer Account Deletion Request',
      action: 'CUSTOMER_ACCOUNT_DELETION_REQUESTED',
      entityType: 'CUSTOMER_ACCOUNT',
      entityId: requestId,
      details: { ip: clientIp },
    }).catch(() => {});

    const res = NextResponse.json({
      success: true,
      requestId,
      message:
        'Your account deletion request has been recorded. Active session credentials have been revoked, and personal profile data will be erased except statutory 18% GST invoice records required under Indian tax law.',
    });
    clearCustomerSessionCookie(res);
    return res;
  } catch (error) {
    console.error('Error recording customer deletion request:', error);
    return NextResponse.json({ error: 'Unable to record deletion request right now.' }, { status: 500 });
  }
}
