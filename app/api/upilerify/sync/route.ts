import { NextRequest, NextResponse } from 'next/server';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { syncMailboxAndMatch, getUpiAutomationTelemetry } from '@/lib/upilerifyEngine';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = await syncMailboxAndMatch(true);
  const telemetry = await getUpiAutomationTelemetry();
  return NextResponse.json({
    ...result,
    recentAlerts: telemetry.recentAlerts,
    verifiedCount: telemetry.verifiedCount,
  });
}
