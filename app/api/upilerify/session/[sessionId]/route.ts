import { NextRequest, NextResponse } from 'next/server';
import { getUpiSessionById, syncMailboxAndMatch, getUpiAutomationConfig } from '@/lib/upilerifyEngine';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { sessionId } = await params;
    let sess = await getUpiSessionById(sessionId);
    if (!sess) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    if (sess.status === 'PENDING' || sess.status === 'CLAIMED') {
      const cfg = await getUpiAutomationConfig();
      if (cfg.enabled && cfg.gmailAddress && cfg.encryptedAppPassword) {
        await Promise.race([
          syncMailboxAndMatch(false).catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 3500)),
        ]);
        sess = (await getUpiSessionById(sessionId)) || sess;
      }
    }

    return NextResponse.json({
      success: true,
      sessionId: sess.id,
      orderId: sess.orderId,
      baseAmount: sess.baseAmount,
      expectedAmount: sess.expectedAmount,
      status: sess.status,
      claimedUtr: sess.claimedUtr || null,
      verifiedUtr: sess.verifiedUtr || null,
      verifiedBank: sess.verifiedBank || null,
      verifiedAmount: sess.verifiedAmount || null,
      matchedTier: sess.matchedTier || null,
      expiresAt: sess.expiresAt,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to inspect payment status' }, { status: 500 });
  }
}
