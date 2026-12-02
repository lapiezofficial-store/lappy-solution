import { NextRequest, NextResponse } from 'next/server';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import {
  getUpiAutomationTelemetry,
  saveUpiAutomationConfig,
} from '@/lib/upilerifyEngine';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const telemetry = await getUpiAutomationTelemetry();
  return NextResponse.json({ success: true, ...telemetry });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const updated = await saveUpiAutomationConfig({
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : undefined,
      enableMicroOffset:
        body.enableMicroOffset !== undefined ? Boolean(body.enableMicroOffset) : undefined,
      allowUnauthenticatedEmails:
        body.allowUnauthenticatedEmails !== undefined
          ? Boolean(body.allowUnauthenticatedEmails)
          : undefined,
      gmailAddress: typeof body.gmailAddress === 'string' ? body.gmailAddress : undefined,
      plainAppPassword:
        typeof body.appPassword === 'string' && body.appPassword.trim()
          ? body.appPassword
          : undefined,
    });

    return NextResponse.json({
      success: true,
      message: 'UPILerify automation settings saved securely!',
      config: {
        enabled: updated.enabled,
        enableMicroOffset: updated.enableMicroOffset,
        allowUnauthenticatedEmails: updated.allowUnauthenticatedEmails,
        gmailAddress: updated.gmailAddress,
        hasAppPassword: Boolean(updated.encryptedAppPassword),
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to save automation settings' },
      { status: 500 }
    );
  }
}
