import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import {
  MAX_PASSWORD_LENGTH,
  getClientIp,
  isSameOriginRequest,
  csrfForbiddenResponse,
  checkRateLimit,
  recordRateLimitFailure,
  clearRateLimit,
  rateLimitErrorResponse,
  signRiderToken,
  riderSessionCookie,
} from '@/lib/security';

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(req);
  const rateKey = `rider-login:${clientIp}`;
  const preLimit = await checkRateLimit(rateKey, 6, 15 * 60 * 1000, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  try {
    const body = await req.json().catch(() => null);
    const phone = typeof body?.phone === 'string' ? body.phone : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!phone || !password || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Phone/Rider ID and valid password are required.' }, { status: 400 });
    }

    const input = phone.trim();
    const digitsOnly = input.replace(/\D/g, '');
    const clean10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;

    const rider = await prisma.rider.findFirst({
      where: {
        OR: [
          { riderCode: input.toUpperCase() },
          ...(clean10
            ? [
                { phone: clean10 },
                { phone: `0${clean10}` },
                { phone: `+91${clean10}` },
                { phone: `91${clean10}` },
              ]
            : []),
          ...(digitsOnly ? [{ phone: digitsOnly }] : []),
          { phone: input },
        ],
      },
    });

    if (!rider) {
      const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
      if (fail.attempts >= 6) return rateLimitErrorResponse(fail.retryAfterSeconds);
      return NextResponse.json({ error: 'Invalid Rider ID/Phone or password.' }, { status: 401 });
    }

    // Verify password BEFORE exposing approval/block state (check exact + trimmed since registration trims)
    const isValid =
      (await bcrypt.compare(password, rider.password)) ||
      (password !== password.trim() && (await bcrypt.compare(password.trim(), rider.password)));
    if (!isValid) {
      const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
      if (fail.attempts >= 6) return rateLimitErrorResponse(fail.retryAfterSeconds);
      return NextResponse.json({ error: 'Invalid Rider ID/Phone or password.' }, { status: 401 });
    }

    await clearRateLimit(rateKey, true);

    if (rider.approvalStatus === 'PENDING') {
      return NextResponse.json(
        {
          error:
            'Your account verification is pending. You can log in once the Lapiez Showroom Manager or Admin approves your application.',
          status: 'PENDING',
          riderCode: rider.riderCode,
        },
        { status: 403 }
      );
    }

    if (rider.approvalStatus === 'REJECTED') {
      return NextResponse.json(
        {
          error: `Your registration was rejected: ${rider.rejectionReason || 'Please contact the showroom team.'}`,
          status: 'REJECTED',
        },
        { status: 403 }
      );
    }

    if (rider.isBlocked) {
      return NextResponse.json(
        {
          error: `Your account has been blocked. ${rider.blockReason ? `Reason: ${rider.blockReason}` : ''}`,
        },
        { status: 403 }
      );
    }

    const token = signRiderToken({ id: rider.id, phone: rider.phone });

    const response = NextResponse.json({
      success: true,
      token,
      rider: {
        id: rider.id,
        riderCode: rider.riderCode,
        name: rider.name,
        phone: rider.phone,
        email: rider.email,
        vehicleType: rider.vehicleType,
        vehicleNumber: rider.vehicleNumber,
        city: rider.city,
        approvalStatus: rider.approvalStatus,
        isOnline: rider.isOnline,
        walletBalance: rider.walletBalance,
        commissionPerOrder: rider.commissionPerOrder,
        bankAccountNo: rider.bankAccountNo,
        bankIfsc: rider.bankIfsc,
        bankUpi: rider.bankUpi,
      },
    });
    response.cookies.set(riderSessionCookie.name, token, riderSessionCookie.options);
    return response;
  } catch (error) {
    console.error('Rider login error:', error);
    return NextResponse.json({ error: 'Authentication failed.' }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(riderSessionCookie.name, '', { ...riderSessionCookie.options, maxAge: 0 });
  return response;
}
