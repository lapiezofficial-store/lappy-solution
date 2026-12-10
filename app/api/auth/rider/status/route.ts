import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  checkRateLimit,
  getClientIp,
  rateLimitErrorResponse,
  recordRateLimitFailure,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function maskPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

/**
 * Public safe Rider application status lookup so /rider/register stays synced
 * after page refresh and updates live when Admin or Manager approves/rejects.
 */
export async function GET(req: NextRequest) {
  const clientIp = getClientIp(req);
  const preCheck = await checkRateLimit(`rider-status:${clientIp}`, 30, 5 * 60 * 1000, false);
  if (preCheck.isBlocked) {
    return rateLimitErrorResponse(preCheck.retryAfterSeconds);
  }
  await recordRateLimitFailure(`rider-status:${clientIp}`, 5 * 60 * 1000, false);

  try {
    const { searchParams } = new URL(req.url);
    const riderCode = searchParams.get('riderCode')?.trim().toUpperCase();
    const rawPhone = searchParams.get('phone')?.trim() || '';
    const digitsOnly = rawPhone.replace(/\D/g, '');
    const clean10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;

    if (!riderCode && !clean10) {
      return NextResponse.json({ exists: false }, { status: 400 });
    }

    const rider = await prisma.rider.findFirst({
      where: {
        OR: [
          ...(riderCode ? [{ riderCode }] : []),
          ...(clean10
            ? [
                { phone: clean10 },
                { phone: `0${clean10}` },
                { phone: `+91${clean10}` },
                { phone: `91${clean10}` },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        riderCode: true,
        name: true,
        phone: true,
        vehicleType: true,
        vehicleNumber: true,
        city: true,
        approvalStatus: true,
        rejectionReason: true,
        isBlocked: true,
      },
    });

    if (!rider) {
      return NextResponse.json({ exists: false });
    }

    return NextResponse.json({
      exists: true,
      rider: {
        ...rider,
        phone: maskPhone(rider.phone),
      },
    });
  } catch {
    return NextResponse.json({ exists: false }, { status: 500 });
  }
}
