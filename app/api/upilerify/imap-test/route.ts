import { NextRequest, NextResponse } from 'next/server';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import {
  decryptSecret,
  getUpiAutomationConfig,
  testImapConnection,
} from '@/lib/upilerifyEngine';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const saved = await getUpiAutomationConfig();
    const email =
      typeof body.gmailAddress === 'string' && body.gmailAddress.trim()
        ? body.gmailAddress.trim()
        : saved.gmailAddress;
    const appPassword =
      typeof body.appPassword === 'string' && body.appPassword.trim()
        ? body.appPassword.trim()
        : decryptSecret(saved.encryptedAppPassword);

    const result = await testImapConnection(email, appPassword);
    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'IMAP test failed' },
      { status: 500 }
    );
  }
}
