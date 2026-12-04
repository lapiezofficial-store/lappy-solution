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
  rateLimitErrorResponse,
} from '@/lib/security';
import { saveVaultEntries } from '@/lib/credentialVault';
import { notifyOpsAlert } from '@/lib/notificationService';

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  const clientIp = getClientIp(req);
  const preLimit = await checkRateLimit(`rider-reg:${clientIp}`, 5, 15 * 60 * 1000, false);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }
  await recordRateLimitFailure(`rider-reg:${clientIp}`, 15 * 60 * 1000, false);

  try {
    const body = await req.json();
    const { name, phone, password, vehicleType, vehicleNumber, dlNumber, city, emergencyContact, email } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Please enter your full name.' }, { status: 400 });
    }

    if (!phone || !phone.trim()) {
      return NextResponse.json({ error: 'Please enter your mobile number.' }, { status: 400 });
    }

    if (!password || typeof password !== 'string' || password.length < 4 || password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json({ error: 'Password must be between 4 and 128 characters.' }, { status: 400 });
    }

    // Normalize phone number: strip non-digits, leading zero, country code
    const digitsOnly = phone.trim().replace(/\D/g, '');
    const cleanPhone = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
    if (cleanPhone.length !== 10) {
      return NextResponse.json({ error: 'Please enter a valid 10-digit mobile number.' }, { status: 400 });
    }

    // Check if phone is already registered under any format
    const exists = await prisma.rider.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: `0${cleanPhone}` },
          { phone: `+91${cleanPhone}` },
          { phone: `91${cleanPhone}` },
          { phone: phone.trim() },
        ],
      },
    });

    if (exists) {
      return NextResponse.json({ 
        error: `This mobile number (${cleanPhone}) is already registered. Your Rider ID is ${exists.riderCode || exists.id.slice(-6)}. Please log in.`,
        alreadyRegistered: true,
        riderCode: exists.riderCode,
      }, { status: 409 });
    }

    // Generate Guaranteed Unique Rider Code (e.g. LAP-RD-001, LAP-RD-002, ...)
    const allRiders = await prisma.rider.findMany({
      select: { riderCode: true },
    });
    const existingCodes = new Set(allRiders.map((r) => r.riderCode?.trim().toUpperCase()).filter(Boolean));

    let maxNum = 0;
    for (const code of existingCodes) {
      const match = code?.match(/LAP-RD-(\d+)/i);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }

    let nextNum = maxNum + 1;
    let riderCode = `LAP-RD-${String(nextNum).padStart(3, '0')}`;
    while (existingCodes.has(riderCode.toUpperCase())) {
      nextNum++;
      riderCode = `LAP-RD-${String(nextNum).padStart(3, '0')}`;
    }

    const hashedPassword = await bcrypt.hash(password.trim(), 10);

    // Create Rider with collision retry loop
    let newRider: any = null;
    for (let attempt = 0; attempt < 7; attempt++) {
      try {
        newRider = await prisma.rider.create({
          data: {
            riderCode,
            name: name.trim(),
            phone: cleanPhone,
            email: email ? email.trim() : null,
            password: hashedPassword,
            vehicleType: vehicleType || 'BIKE',
            vehicleNumber: vehicleNumber ? vehicleNumber.trim().toUpperCase() : null,
            dlNumber: dlNumber ? dlNumber.trim().toUpperCase() : null,
            city: city ? city.trim() : 'Garhwa',
            emergencyContact: emergencyContact ? emergencyContact.trim() : null,
            approvalStatus: 'PENDING', // Requires approval from Showroom Staff or Admin
            commissionPerOrder: 25,
            isOnline: false,
            isBlocked: false,
          },
        });
        break;
      } catch (err: any) {
        const errStr = `${err?.message || ''} ${JSON.stringify(err?.meta || '')}`.toLowerCase();
        if (err.code === 'P2002') {
          if (errStr.includes('phone')) {
            return NextResponse.json({
              error: `This phone number (${cleanPhone}) is already registered. Please log in.`,
              alreadyRegistered: true,
            }, { status: 409 });
          }
          // Collision on riderCode or unique constraint - increment and generate guaranteed fresh code
          nextNum = nextNum + Math.floor(1 + Math.random() * 5);
          riderCode = `LAP-RD-${String(nextNum).padStart(3, '0')}`;
          continue;
        }
        throw err;
      }
    }

    if (!newRider) {
      throw new Error('Could not generate a Rider ID. Please try again.');
    }

    // Record registration submission in RiderActivity timeline
    await prisma.riderActivity.create({
      data: {
        riderId: newRider.id,
        activityType: 'REGISTRATION_SUBMITTED',
        title: 'New Rider Registered (Pending Verification)',
        description: `Rider ${newRider.name} (${newRider.riderCode}, phone: ${newRider.phone}) submitted a registration request. Pending Showroom Staff or Admin verification.`,
        locationText: newRider.city || 'Garhwa',
      },
    }).catch(() => {});

    await saveVaultEntries({ riderPasswords: { [newRider.id]: password.trim() } }).catch(() => {});

    // Notify Admin & Manager bell alerts with direct link to Riders Pending tab
    await notifyOpsAlert({
      type: 'SYSTEM',
      title: 'New Rider Approval Required',
      message: `${newRider.name} (${newRider.riderCode} • ${newRider.phone}) submitted a rider application.`,
      link: '/admin?tab=riders&sub=PENDING',
      metadata: { category: 'RIDER', riderId: newRider.id, riderCode: newRider.riderCode },
    }).catch(() => {});

    const { password: _, ...sanitized } = newRider;

    return NextResponse.json({
      success: true,
      status: 'PENDING',
      message: `Registration successful! Your Rider ID is ${riderCode}. Your account will activate once verified by Showroom Staff or Admin.`,
      rider: sanitized,
    });
  } catch (error: any) {
    console.error('Rider registration error:', error);
    return NextResponse.json({ 
      error: 'Registration failed: ' + (error.message || 'Please check your details and try again.') 
    }, { status: 500 });
  }
}
