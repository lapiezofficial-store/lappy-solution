import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getClientIp, checkRateLimit, recordRateLimitFailure, rateLimitErrorResponse } from '@/lib/security';
import { createOrRefreshUpiSession } from '@/lib/upilerifyEngine';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const preLimit = await checkRateLimit(`upilerify-sess:${ip}`, 30, 5 * 60 * 1000, false);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }
  await recordRateLimitFailure(`upilerify-sess:${ip}`, 5 * 60 * 1000, false);

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const baseAmount = Number(body.amount);

    if (!orderId || !Number.isFinite(baseAmount) || baseAmount <= 0) {
      return NextResponse.json(
        { error: 'Valid orderId and positive amount required' },
        { status: 400 }
      );
    }

    const paymentSettings = await prisma.paymentSettings
      .findUnique({ where: { id: 'default' } })
      .catch(() => null);

    const merchantUpiId = paymentSettings?.upiId || 'lappy.solution@ybl';
    const merchantName = paymentSettings?.upiName || 'LAPIEZ GARHWA';

    const created = await createOrRefreshUpiSession({
      orderId,
      baseAmount,
      merchantUpiId,
      merchantName,
    });

    return NextResponse.json({
      success: true,
      sessionId: created.session.id,
      orderId: created.session.orderId,
      baseAmount: created.session.baseAmount,
      expectedAmount: created.session.expectedAmount,
      status: created.session.status,
      expiresAt: created.session.expiresAt,
      upiUri: created.upiUri,
      apps: created.apps,
      automationActive: created.automationActive,
      microOffsetEnabled: created.microOffsetEnabled,
      merchantUpiId,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to initialize UPI session' },
      { status: 500 }
    );
  }
}
