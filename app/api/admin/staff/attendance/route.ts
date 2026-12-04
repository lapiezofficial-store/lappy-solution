import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { hasStaffOrAdminSession, hasManagerOrAdminSession } from '@/lib/staffAuth';
import { saveVaultEntries } from '@/lib/credentialVault';
import { writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface AttendanceRecord {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  date: string; // YYYY-MM-DD
  status: 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE';
  checkInTime?: string; // e.g. "09:30 AM"
  checkOutTime?: string; // e.g. "07:30 PM"
  notes?: string;
  markedBy?: string; // "ADMIN" | "MANAGER" | "SELF"
  updatedAt: string;
}

async function getStoredAttendance(): Promise<Record<string, AttendanceRecord>> {
  try {
    const record = await prisma.customPage.findUnique({
      where: { slug: '_system_staff_attendance' },
    });
    if (record?.content) {
      const parsed = JSON.parse(record.content);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (err) {
    console.warn('Could not read attendance from DB:', err);
  }
  return {};
}

async function saveStoredAttendance(data: Record<string, AttendanceRecord>) {
  await prisma.customPage.upsert({
    where: { slug: '_system_staff_attendance' },
    update: {
      content: JSON.stringify(data),
      updatedAt: new Date(),
    },
    create: {
      slug: '_system_staff_attendance',
      title: 'System Staff Attendance Records',
      content: JSON.stringify(data),
      status: 'draft',
    },
  });
}

function getSafeDateParam(raw: string | null): string {
  const todayStr = new Date().toISOString().split('T')[0];
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  return todayStr;
}

// GET: Fetch attendance (Admin & Manager see full roster; Staff sees own records only)
export async function GET(request: NextRequest) {
  try {
    const opsSess = hasManagerOrAdminSession(request);
    const staffSess = opsSess.authorized ? opsSess : hasStaffOrAdminSession(request);
    if (!staffSess.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const dateParam = getSafeDateParam(searchParams.get('date'));
    const rawMonth = searchParams.get('month');
    const monthParam = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth.trim()) ? rawMonth.trim() : null;
    const staffIdParam = opsSess.authorized ? searchParams.get('staffId') : (staffSess.staffId || '__NONE__');

    const allStaff = await prisma.staffUser.findMany({
      ...(opsSess.authorized ? {} : { where: { id: staffSess.staffId || '__NONE__' } }),
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        staffCode: true,
        name: true,
        phone: true,
        role: true,
        isBlocked: true,
      },
    });

    const store = await getStoredAttendance();
    const records = Object.values(store).filter((r) => r && typeof r.date === 'string');

    let filtered = records;
    if (monthParam) {
      filtered = filtered.filter((r) => r.date.startsWith(monthParam));
    } else if (dateParam && !staffIdParam) {
      filtered = filtered.filter((r) => r.date === dateParam);
    }

    if (staffIdParam) {
      filtered = filtered.filter((r) => r.staffId === staffIdParam);
    }

    filtered = [...filtered].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const knownStaffIds = new Set(allStaff.map((s) => s.id));
    const todaySheet = allStaff.map((s) => {
      const key = `${s.id}_${dateParam}`;
      const existing = store[key];
      return {
        staffId: s.id,
        staffCode: s.staffCode,
        staffName: s.name,
        role: s.role,
        phone: s.phone,
        isBlocked: s.isBlocked,
        date: dateParam,
        status: existing?.status || 'NOT_MARKED',
        checkInTime: existing?.checkInTime || null,
        checkOutTime: existing?.checkOutTime || null,
        notes: existing?.notes || '',
        markedBy: existing?.markedBy || null,
      };
    });

    if (opsSess.authorized) {
      for (const r of records) {
        if (r.date === dateParam && !knownStaffIds.has(r.staffId)) {
          todaySheet.push({
            staffId: r.staffId,
            staffCode: r.staffCode || 'PIN-DESK',
            staffName: r.staffName || 'Counter Staff',
            role: 'COUNTER',
            phone: '',
            isBlocked: false,
            date: dateParam,
            status: r.status || 'PRESENT',
            checkInTime: r.checkInTime || null,
            checkOutTime: r.checkOutTime || null,
            notes: r.notes || '',
            markedBy: r.markedBy || null,
          });
        }
      }
    }

    const presentCount = todaySheet.filter((s) => s.status === 'PRESENT').length;
    const absentCount = todaySheet.filter((s) => s.status === 'ABSENT').length;
    const halfDayCount = todaySheet.filter((s) => s.status === 'HALF_DAY').length;
    const leaveCount = todaySheet.filter((s) => s.status === 'LEAVE').length;

    return NextResponse.json({
      success: true,
      date: dateParam,
      stats: {
        totalStaff: todaySheet.length,
        presentCount,
        absentCount,
        halfDayCount,
        leaveCount,
        notMarkedCount: todaySheet.length - (presentCount + absentCount + halfDayCount + leaveCount),
      },
      todaySheet,
      history: filtered,
      records: filtered,
      attendance: opsSess.authorized ? store : {},
    });
  } catch (error: any) {
    console.error('Error fetching attendance:', error);
    return NextResponse.json({ error: 'Failed to fetch attendance: ' + error.message }, { status: 500 });
  }
}

// POST: Mark / Update Attendance
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const opsSess = hasManagerOrAdminSession(request);
    const session = opsSess.authorized ? opsSess : hasStaffOrAdminSession(request);
    if (!session.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const {
      staffId: rawStaffId,
      staffCode: bodyStaffCode,
      staffName: bodyStaffName,
      status, // "PRESENT" | "ABSENT" | "HALF_DAY" | "LEAVE"
      date,
      checkInTime,
      checkOutTime,
      notes,
      markedBy,
      adminKey,
    } = body;

    if (!opsSess.authorized && rawStaffId && rawStaffId !== 'current' && session.staffId && rawStaffId !== session.staffId) {
      return NextResponse.json({ error: 'Staff members can only update their own attendance.' }, { status: 403 });
    }

    const targetDate = getSafeDateParam(typeof date === 'string' ? date : null);

    if (!status || !['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'].includes(status)) {
      return NextResponse.json({ error: 'Valid attendance status is required' }, { status: 400 });
    }

    const candidateId =
      rawStaffId && rawStaffId !== 'current'
        ? String(rawStaffId).trim()
        : session.staffId || '';
    const candidateCode =
      (typeof bodyStaffCode === 'string' && bodyStaffCode.trim()) ||
      session.staffCode ||
      '';
    const candidateName =
      (typeof bodyStaffName === 'string' && bodyStaffName.trim()) ||
      session.staffName ||
      '';

    let staff: { id: string; staffCode: string; name: string } | null = null;
    if (candidateId) {
      staff = await prisma.staffUser.findUnique({
        where: { id: candidateId },
        select: { id: true, staffCode: true, name: true },
      });
    }
    if (!staff && candidateCode && candidateCode !== 'PIN-DESK' && candidateCode !== 'COUNTER') {
      staff = await prisma.staffUser.findFirst({
        where: { staffCode: { equals: candidateCode, mode: 'insensitive' } },
        select: { id: true, staffCode: true, name: true },
      });
    }
    if (!staff && candidateName && candidateName !== 'Showroom Staff' && candidateName !== 'Counter Staff') {
      staff = await prisma.staffUser.findFirst({
        where: { name: { equals: candidateName, mode: 'insensitive' } },
        select: { id: true, staffCode: true, name: true },
      });
    }

    let resolvedStaff: { id: string; staffCode: string; name: string } | null = staff;
    if (!resolvedStaff && (session.authorized || candidateCode || candidateName)) {
      const safeName = candidateName || 'Counter Staff';
      const safeCode = candidateCode || 'PIN-DESK';
      const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'counter';
      resolvedStaff = {
        id: `desk_${safeCode.toLowerCase()}_${slug}`,
        staffCode: safeCode,
        name: safeName,
      };
    }

    if (!resolvedStaff) {
      return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
    }

    const key = `${resolvedStaff.id}_${targetDate}`;
    const store = await getStoredAttendance();

    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const record: AttendanceRecord = {
      id: key,
      staffId: resolvedStaff.id,
      staffCode: resolvedStaff.staffCode,
      staffName: resolvedStaff.name,
      date: targetDate,
      status,
      checkInTime: checkInTime || (status === 'PRESENT' || status === 'HALF_DAY' ? nowTime : undefined),
      checkOutTime: checkOutTime || store[key]?.checkOutTime,
      notes: notes || '',
      markedBy: markedBy || (opsSess.authorized || adminKey ? (opsSess.role === 'MANAGER' ? 'MANAGER' : 'ADMIN') : 'SELF'),
      updatedAt: new Date().toISOString(),
    };

    store[key] = record;
    await saveStoredAttendance(store);

    return NextResponse.json({
      success: true,
      message: `Attendance for ${resolvedStaff.name} (${resolvedStaff.staffCode}) marked as '${status}'!`,
      record,
    });
  } catch (error: any) {
    console.error('Error marking attendance:', error);
    return NextResponse.json({ error: 'Failed to mark attendance: ' + error.message }, { status: 500 });
  }
}

// PUT: Add Staff Member in Attendance Register (Admin + Manager ONLY)
export async function PUT(request: NextRequest) {
  if (!isSameOriginRequest(request)) return csrfForbiddenResponse();
  const opsSess = hasManagerOrAdminSession(request);
  if (!opsSess.authorized) {
    return NextResponse.json({ error: 'Only Admin or Manager can add staff in Attendance.' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    const requestedRole = typeof body?.role === 'string' && ['COUNTER', 'TECHNICIAN', 'MANAGER'].includes(body.role.toUpperCase())
      ? body.role.toUpperCase()
      : 'COUNTER';

    if (opsSess.role !== 'ADMIN' && requestedRole === 'MANAGER') {
      return NextResponse.json({ error: 'Only Admin can create Manager accounts.' }, { status: 403 });
    }
    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Staff member name (at least 2 characters) is required.' }, { status: 400 });
    }
    if (!password || password.length < 4 || password.length > 64) {
      return NextResponse.json({ error: 'Initial password must be between 4 and 64 characters.' }, { status: 400 });
    }

    const digitsOnly = rawPhone.replace(/\D/g, '').slice(-10);
    let cleanPhone = digitsOnly.length === 10 ? digitsOnly : '';
    if (cleanPhone) {
      const existsPhone = await prisma.staffUser.findUnique({ where: { phone: cleanPhone } });
      if (existsPhone) {
        return NextResponse.json({ error: `Staff member with phone ${cleanPhone} already exists.` }, { status: 409 });
      }
    } else {
      cleanPhone = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
      while (await prisma.staffUser.findUnique({ where: { phone: cleanPhone } })) {
        cleanPhone = `98${Math.floor(10000000 + Math.random() * 90000000)}`;
      }
    }

    const allStaff = await prisma.staffUser.findMany({ select: { staffCode: true } });
    const existingCodes = new Set(allStaff.map((s) => s.staffCode?.trim().toUpperCase()).filter(Boolean));
    let maxNum = 0;
    for (const c of existingCodes) {
      const m = c?.match(/LAP-STF-(\d+)/i);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    let suffix = maxNum + 1;
    let staffCode = `LAP-STF-${String(suffix).padStart(3, '0')}`;
    while (existingCodes.has(staffCode)) {
      suffix += 1;
      staffCode = `LAP-STF-${String(suffix).padStart(3, '0')}`;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const created = await prisma.staffUser.create({
      data: {
        staffCode,
        name,
        phone: cleanPhone,
        password: hashedPassword,
        role: requestedRole,
        canHandleOrders: false,
        canHandleWarranty: false,
      },
      select: { id: true, staffCode: true, name: true, phone: true, role: true },
    });

    await saveVaultEntries({ staffPasswords: { [created.id]: password } }).catch(() => {});
    await writeAuditLog({
      actorRole: opsSess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: opsSess.staffId || 'ADMIN',
      actorName: opsSess.staffName || 'Manager',
      action: 'ADD_STAFF_ATTENDANCE_MEMBER',
      entityType: 'STAFF',
      entityId: created.staffCode,
      details: { name: created.name, role: created.role },
    });

    return NextResponse.json({ success: true, staff: created, message: `${created.name} (${created.staffCode}) added!` });
  } catch (error: any) {
    console.error('Error adding staff in attendance:', error);
    return NextResponse.json({ error: error?.message || 'Failed to add staff member.' }, { status: 500 });
  }
}

// DELETE: Remove Staff Member from Attendance & Roster (Admin + Manager ONLY)
export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) return csrfForbiddenResponse();
  const opsSess = hasManagerOrAdminSession(request);
  if (!opsSess.authorized) {
    return NextResponse.json({ error: 'Only Admin or Manager can remove staff from Attendance.' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const staffId = (searchParams.get('staffId') || '').trim();
    if (!staffId) {
      return NextResponse.json({ error: 'staffId is required.' }, { status: 400 });
    }

    const existing = await prisma.staffUser.findUnique({
      where: { id: staffId },
      select: { id: true, staffCode: true, name: true, role: true },
    });

    if (existing) {
      if (existing.role === 'MANAGER' && opsSess.role !== 'ADMIN') {
        return NextResponse.json({ error: 'Only Admin can remove a Manager account.' }, { status: 403 });
      }
      await prisma.staffUser.delete({ where: { id: existing.id } });
    }

    const store = await getStoredAttendance();
    let changed = false;
    for (const k of Object.keys(store)) {
      if (k.startsWith(`${staffId}_`) || store[k]?.staffId === staffId) {
        delete store[k];
        changed = true;
      }
    }
    if (changed) {
      await saveStoredAttendance(store);
    }

    await writeAuditLog({
      actorRole: opsSess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: opsSess.staffId || 'ADMIN',
      actorName: opsSess.staffName || 'Manager',
      action: 'REMOVE_STAFF_ATTENDANCE_MEMBER',
      entityType: 'STAFF',
      entityId: existing?.staffCode || staffId,
      details: { name: existing?.name || staffId },
    });

    return NextResponse.json({ success: true, message: 'Staff member removed from attendance.' });
  } catch (error: any) {
    console.error('Error removing staff from attendance:', error);
    return NextResponse.json({ error: error?.message || 'Failed to remove staff member.' }, { status: 500 });
  }
}
