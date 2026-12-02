import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasStaffOrAdminSession } from '@/lib/staffAuth';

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
  markedBy?: string; // "ADMIN" | "SELF"
  updatedAt: string;
}

// Helper to get persistent attendance store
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

// Helper to save persistent attendance store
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

// GET: Fetch attendance for a date, month, or staff
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const dateParam = getSafeDateParam(searchParams.get('date'));
    const rawMonth = searchParams.get('month');
    const monthParam = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth.trim()) ? rawMonth.trim() : null;
    const staffIdParam = searchParams.get('staffId');

    const allStaff = await prisma.staffUser.findMany({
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

    // Filter records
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

    // Compute today's sheet for all active staff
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

    // Include desk / virtual PIN check-ins recorded on this date so counter staff appear in history & sheet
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
      attendance: store,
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
    const session = hasStaffOrAdminSession(request);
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

    const targetDate = getSafeDateParam(typeof date === 'string' ? date : null);

    if (!status || !['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'].includes(status)) {
      return NextResponse.json({ error: 'Valid attendance status required hai' }, { status: 400 });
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

    // Resolve registered DB staff by id, staffCode, or name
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

    // Fallback for PIN-DESK / authenticated desk staff without individual DB StaffUser row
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
      return NextResponse.json({ error: 'Staff member nahi mila' }, { status: 404 });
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
      markedBy: markedBy || (adminKey ? 'ADMIN' : 'STAFF'),
      updatedAt: new Date().toISOString(),
    };

    store[key] = record;
    await saveStoredAttendance(store);

    return NextResponse.json({
      success: true,
      message: `${resolvedStaff.name} (${resolvedStaff.staffCode}) ki attendance '${status}' mark ho gayi!`,
      record,
    });
  } catch (error: any) {
    console.error('Error marking attendance:', error);
    return NextResponse.json({ error: 'Failed to mark attendance: ' + error.message }, { status: 500 });
  }
}
