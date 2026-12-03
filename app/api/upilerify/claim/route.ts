import { NextRequest, NextResponse } from 'next/server';
import { getClientIp, checkRateLimit, recordRateLimitFailure, rateLimitErrorResponse } from '@/lib/security';
import { claimSessionUtr } from '@/lib/upilerifyEngine';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const preLimit = await checkRateLimit(`upilerify-claim:${ip}`, 60, 5 * 60 * 1000, false);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const utr = String(body.utr || '').trim();
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : undefined;
    const orderId = typeof body.orderId === 'string' ? body.orderId : undefined;

    const result = await claimSessionUtr({ sessionId, orderId, utr });
    if (!result.ok) {
      await recordRateLimitFailure(`upilerify-claim:${ip}`, 5 * 60 * 1000, false);
      return NextResponse.json(
        { success: false, error: result.error },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json({
      success: true,
      verified: Boolean(result.verified),
      session: result.session || null,
      message: result.verified
        ? 'UTR & Payment automatically confirmed by Bank Email!'
        : 'UTR valid & locked for this order (bank confirmation pending).',
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'UTR verification failed' },
      { status: 500 }
    );
  }
}
