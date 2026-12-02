import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { verifyStaffPin } from '@/lib/staffAuth';
import {
  MAX_PASSWORD_LENGTH,
  getClientIp,
  isSameOriginRequest,
  csrfForbiddenResponse,
  checkRateLimit,
  recordRateLimitFailure,
  clearRateLimit,
  rateLimitErrorResponse,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const rateKey = `staff-verify:${clientIp}`;
  const preLimit = await checkRateLimit(rateKey, 8, 15 * 60 * 1000, true);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawInput =
      typeof body?.code === 'string'
        ? body.code
        : typeof body?.staffCode === 'string'
        ? body.staffCode
        : typeof body?.pin === 'string'
        ? body.pin
        : typeof body?.password === 'string'
        ? body.password
        : '';

    if (!rawInput || rawInput.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { valid: false, error: 'Valid Staff Code or PIN is required.' },
        { status: 400 }
      );
    }

    const cleanInput = rawInput.trim().toUpperCase();

    // 1. Search active staff users by exact Staff Code (min 4 chars) OR exact password match
    const staffMembers = await prisma.staffUser.findMany({
      where: { isBlocked: false },
      select: {
        id: true,
        name: true,
        staffCode: true,
        role: true,
        canHandleOrders: true,
        password: true,
      },
    });

    let matchedStaff: (typeof staffMembers)[number] | null = null;

    for (const staff of staffMembers) {
      if (cleanInput.length >= 4 && staff.staffCode.toUpperCase() === cleanInput) {
        matchedStaff = staff;
        break;
      }

      if (staff.password) {
        try {
          const isPassMatch = await bcrypt.compare(rawInput, staff.password);
          if (isPassMatch) {
            matchedStaff = staff;
            break;
          }
        } catch {}
      }
    }

    // 2. Fallback: configured Counter PIN / Admin Password verification (timing-safe)
    if (!matchedStaff) {
      const isPinValid = await verifyStaffPin(rawInput);
      if (isPinValid) {
        await clearRateLimit(rateKey, true);
        return NextResponse.json({
          valid: true,
          staff: {
            id: 'counter-master',
            name: 'Store Counter Manager',
            staffCode: 'LAP-CTR-01',
            role: 'COUNTER',
          },
        });
      }

      const fail = await recordRateLimitFailure(rateKey, 15 * 60 * 1000, true);
      if (fail.attempts >= 8) {
        return rateLimitErrorResponse(fail.retryAfterSeconds);
      }
      return NextResponse.json(
        { valid: false, error: 'Invalid Staff Code or PIN.' },
        { status: 401 }
      );
    }

    if (!matchedStaff.canHandleOrders) {
      return NextResponse.json(
        { valid: false, error: 'This staff account does not have permission to process orders.' },
        { status: 403 }
      );
    }

    await clearRateLimit(rateKey, true);

    await prisma.staffUser
      .update({
        where: { id: matchedStaff.id },
        data: { lastActiveAt: new Date() },
      })
      .catch(() => {});

    return NextResponse.json({
      valid: true,
      staff: {
        id: matchedStaff.id,
        name: matchedStaff.name,
        staffCode: matchedStaff.staffCode,
        role: matchedStaff.role,
      },
    });
  } catch (error) {
    console.error('Staff verify error:', error);
    return NextResponse.json(
      { valid: false, error: 'Staff verification failed.' },
      { status: 500 }
    );
  }
}
