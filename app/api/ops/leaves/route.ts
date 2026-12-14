import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF', 'RIDER']);
  if (!auth.ok) return auth.response;

  try {
    const where =
      auth.actor.role === 'ADMIN' || auth.actor.role === 'MANAGER'
        ? {}
        : { employeeId: auth.actor.actorId };

    const leaves = await prisma.leaveRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ success: true, leaves });
  } catch {
    return NextResponse.json({ error: 'Failed to load leave requests.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF', 'RIDER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const fromDate = String(body.fromDate || '').trim();
    const toDate = String(body.toDate || fromDate).trim();
    const reason = String(body.reason || '').trim();

    if (!fromDate || !reason) {
      return NextResponse.json({ error: 'Date and reason are required.' }, { status: 400 });
    }

    const leave = await prisma.leaveRequest.create({
      data: {
        employeeType: auth.actor.role === 'RIDER' ? 'RIDER' : 'STAFF',
        employeeId: auth.actor.actorId,
        employeeName: auth.actor.actorName,
        employeeCode: auth.actor.actorCode,
        fromDate,
        toDate,
        reason,
        status: 'PENDING',
      },
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'SUBMIT_LEAVE',
      entityType: 'LEAVE',
      entityId: leave.id,
      details: { fromDate, toDate, reason },
    }).catch(() => {});

    return NextResponse.json({ success: true, leave });
  } catch {
    return NextResponse.json({ error: 'Failed to submit leave request.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    const status = String(body.status || '').toUpperCase();
    if (!id || !['APPROVED', 'REJECTED'].includes(status)) {
      return NextResponse.json({ error: 'Valid id and APPROVED/REJECTED status required.' }, { status: 400 });
    }

    const updated = await prisma.leaveRequest.update({
      where: { id },
      data: {
        status,
        reviewedByName: auth.actor.actorName,
      },
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: `LEAVE_${status}`,
      entityType: 'LEAVE',
      entityId: id,
    });

    return NextResponse.json({ success: true, leave: updated });
  } catch {
    return NextResponse.json({ error: 'Failed to update leave request.' }, { status: 500 });
  }
}
