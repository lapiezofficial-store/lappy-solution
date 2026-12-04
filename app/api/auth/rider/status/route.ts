import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Public safe Rider application status lookup so /rider/register stays synced
 * after page refresh and updates live when Admin or Manager approves/rejects.
 */
export async function GET(req: NextRequest) {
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

    return NextResponse.json({ exists: true, rider });
  } catch {
    return NextResponse.json({ exists: false }, { status: 500 });
  }
}
