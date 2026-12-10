import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  clearCustomerSessionCookie,
  getVerifiedCustomerSession,
  mergeAndSetCustomerSessionCookie,
  normalizePhone10,
  signClaimAccessToken,
  signOrderAccessToken,
  verifyClaimAccessToken,
  verifyOrderAccessToken,
  verifySupabaseCustomerAccessToken,
} from '@/lib/customerAuth';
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

export async function GET(request: Request) {
  const session = getVerifiedCustomerSession(request);
  if (!session) {
    return NextResponse.json({ authenticated: false, orderIds: [], claimIds: [] });
  }
  return NextResponse.json({
    authenticated: true,
    hasVerifiedIdentity: Boolean(session.sub || session.email || session.phone),
    sub: session.sub || null,
    email: session.email || null,
    phone: session.phone || null,
    orderIds: session.orderIds || [],
    claimIds: session.claimIds || [],
  });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const limitKey = `customer-session:${clientIp}`;
  const preCheck = await checkRateLimit(limitKey, 20, 10 * 60 * 1000, false);
  if (preCheck.isBlocked) {
    return rateLimitErrorResponse(preCheck.retryAfterSeconds);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  // 1. Exchange verified Supabase OAuth / OTP JWT for an HttpOnly server session cookie
  if (typeof body.supabaseAccessToken === 'string' && body.supabaseAccessToken.trim()) {
    const verified = await verifySupabaseCustomerAccessToken(body.supabaseAccessToken.trim());
    if (!verified.valid) {
      await recordRateLimitFailure(limitKey, 10 * 60 * 1000, false);
      return NextResponse.json({ error: 'Invalid or expired customer auth token.' }, { status: 401 });
    }

    const res = NextResponse.json({
      success: true,
      verifiedIdentity: true,
      sub: verified.sub || null,
      email: verified.email || null,
      phone: verified.phone || null,
    });
    mergeAndSetCustomerSessionCookie(res, request, {
      sub: verified.sub,
      email: verified.email,
      phone: verified.phone,
    });
    return res;
  }

  // 2. Verify possession of a specific Order (signed orderToken OR orderId + registered 10-digit phone)
  if (typeof body.orderId === 'string' && body.orderId.trim()) {
    const cleanOrderId = body.orderId.trim();
    const order = await prisma.order.findFirst({
      where: {
        OR: [{ orderId: { equals: cleanOrderId, mode: 'insensitive' } }, { id: cleanOrderId }],
      },
      select: { id: true, orderId: true, phone: true },
    });

    if (!order) {
      await recordRateLimitFailure(limitKey, 10 * 60 * 1000, false);
      return NextResponse.json({ error: 'Order not found or verification failed.' }, { status: 404 });
    }

    const suppliedToken = typeof body.orderToken === 'string' ? body.orderToken.trim() : '';
    const suppliedPhone = normalizePhone10(typeof body.phone === 'string' ? body.phone : '');
    const orderPhone = normalizePhone10(order.phone);

    const tokenValid = Boolean(suppliedToken && verifyOrderAccessToken(order.orderId, suppliedToken));
    const phoneValid = Boolean(suppliedPhone && orderPhone && suppliedPhone === orderPhone);

    if (!tokenValid && !phoneValid) {
      await recordRateLimitFailure(limitKey, 10 * 60 * 1000, false);
      return NextResponse.json({ error: 'Invalid phone number or verification token for this order.' }, { status: 403 });
    }

    const res = NextResponse.json({
      success: true,
      orderId: order.orderId,
      orderAccessToken: signOrderAccessToken(order.orderId),
    });
    mergeAndSetCustomerSessionCookie(res, request, {
      addOrderId: order.orderId,
    });
    return res;
  }

  // 3. Verify possession of a specific Warranty Claim (claimToken OR claimId + registered 10-digit phone)
  if (typeof body.claimId === 'string' && body.claimId.trim()) {
    const cleanClaimId = body.claimId.trim();
    const claim = await prisma.warrantyClaim.findFirst({
      where: {
        OR: [{ claimId: { equals: cleanClaimId, mode: 'insensitive' } }, { id: cleanClaimId }],
      },
      select: { id: true, claimId: true, customerPhone: true },
    });

    if (!claim) {
      await recordRateLimitFailure(limitKey, 10 * 60 * 1000, false);
      return NextResponse.json({ error: 'Warranty claim not found or verification failed.' }, { status: 404 });
    }

    const suppliedToken = typeof body.claimToken === 'string' ? body.claimToken.trim() : '';
    const suppliedPhone = normalizePhone10(typeof body.phone === 'string' ? body.phone : '');
    const claimPhone = normalizePhone10(claim.customerPhone);

    const tokenValid = Boolean(suppliedToken && verifyClaimAccessToken(claim.claimId, suppliedToken));
    const phoneValid = Boolean(suppliedPhone && claimPhone && suppliedPhone === claimPhone);

    if (!tokenValid && !phoneValid) {
      await recordRateLimitFailure(limitKey, 10 * 60 * 1000, false);
      return NextResponse.json({ error: 'Invalid phone number or verification token for this warranty claim.' }, { status: 403 });
    }

    const res = NextResponse.json({
      success: true,
      claimId: claim.claimId,
      claimAccessToken: signClaimAccessToken(claim.claimId),
    });
    mergeAndSetCustomerSessionCookie(res, request, {
      addClaimId: claim.claimId,
    });
    return res;
  }

  return NextResponse.json({ error: 'Missing verification credentials.' }, { status: 400 });
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  const res = NextResponse.json({ success: true });
  clearCustomerSessionCookie(res);
  return res;
}
